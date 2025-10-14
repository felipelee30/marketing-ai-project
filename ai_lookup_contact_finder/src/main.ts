import path from "path";
import fs from "fs";
import { config } from "./config";
import { logger, initLogger } from "./utils/logger";
import { XlsxReaderService } from "./services/xlsx-reader.service";
import { HunterService } from "./services/hunter.service";
import { AnthropicService } from "./services/anthropic.service";
import { OutputService, ExecutionStatistics } from "./services/output.service";
import { buildEmailSearchPrompt } from "./utils/prompts";
import { Contact, CompanyResult, RowResult } from "./types/contact.types";
import {
  extractDomain,
  convertToContact,
  deduplicateContacts,
  areSameCompany,
  parseClaudeJSON,
} from "./utils/contact.utils";

async function main() {
  const startTime = performance.now();

  // Declare at function scope for access in finally block
  let inputFile = "";
  const results: RowResult[] = [];
  const stats: ExecutionStatistics = {
    totalCompaniesSearched: 0,
    hunterSuccesses: 0,
    claudeCallsMade: 0,
    retriesWithoutJobTitles: 0,
  };

  const timestamp = new Date().toISOString().replace(/:/g, "-").split(".")[0];
  const logFilePath = path.join(config.outputDir, `log_${timestamp}.txt`);

  if (!fs.existsSync(config.outputDir)) {
    fs.mkdirSync(config.outputDir, { recursive: true });
  }

  initLogger(logFilePath);

  const xlsxReader = new XlsxReaderService();
  const hunterService = new HunterService();
  const anthropicService = new AnthropicService();
  const outputService = new OutputService();

  try {
    logger.info("Starting AI Lookup Contact Finder");
    logger.debug("Configuration:", {
      aiModel: config.aiModel,
      maxRows: config.maxRows,
      rowOffset: config.rowOffset,
      debugMode: config.debugMode,
    });

    inputFile = path.join(config.inputDir, "100_ai_lookup.xlsx");
    logger.info(`Reading file: ${inputFile}`);

    const data = xlsxReader.readRows(
      inputFile,
      config.rowOffset,
      config.maxRows,
    );

    logger.info(`Successfully read ${data.length} rows from the file`);
    logger.debug("Sample data:", data.slice(0, 2));

    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      logger.info(
        `\n========== Processing row ${i + 1}/${data.length} ==========`,
      );

      const ownerName = row["Owner Name"];
      const developerName = row["Developer Name"];
      const propertyName = row["Property Name"];
      const location = row["Market Name"];

      let ownerContacts: Contact[] = [];
      let developerContacts: Contact[] = [];
      let ownerSource: "hunter_company" | "hunter_domain" | "claude_direct" =
        "hunter_company";
      let developerSource:
        | "hunter_company"
        | "hunter_domain"
        | "claude_direct" = "hunter_company";

      const failedCompanies: Array<{
        name: string;
        role: "owner" | "developer";
      }> = [];

      // 1. Initial Hunter.io company searches
      logger.info("\n--- Phase 1: Hunter.io Company Search ---");

      if (ownerName && typeof ownerName === "string" && ownerName.trim()) {
        stats.totalCompaniesSearched++;
        try {
          logger.info(`Searching Hunter.io for owner: "${ownerName}"`);
          let result = await hunterService.domainSearch({
            company: ownerName.trim(),
            job_titles: config.jobTitleMainKeywords,
          });

          if (result.data.emails.length < 2) {
            logger.info(
              `Only ${result.data.emails.length} contact(s) found, retrying without job title filters...`,
            );
            stats.retriesWithoutJobTitles++;
            result = await hunterService.domainSearch({
              company: ownerName.trim(),
            });
          }

          if (result.data.emails.length > 0) {
            ownerContacts = result.data.emails as Contact[];
            stats.hunterSuccesses++;
            logger.info(
              `✓ Found ${ownerContacts.length} contacts for owner via Hunter.io`,
            );
          } else {
            logger.warn(`✗ No contacts found for owner via Hunter.io`);
            failedCompanies.push({ name: ownerName.trim(), role: "owner" });
          }
        } catch (error: any) {
          logger.error(`Failed to search Hunter.io for owner:`, error.message);
          failedCompanies.push({ name: ownerName.trim(), role: "owner" });
        }
      }

      if (
        developerName &&
        typeof developerName === "string" &&
        developerName.trim() &&
        !areSameCompany(developerName, ownerName)
      ) {
        stats.totalCompaniesSearched++;
        try {
          logger.info(`Searching Hunter.io for developer: "${developerName}"`);
          let result = await hunterService.domainSearch({
            company: developerName.trim(),
            job_titles: config.jobTitleMainKeywords,
          });

          if (result.data.emails.length < 2) {
            logger.info(
              `Only ${result.data.emails.length} contact(s) found, retrying without job title filters...`,
            );
            stats.retriesWithoutJobTitles++;
            result = await hunterService.domainSearch({
              company: developerName.trim(),
            });
          }

          if (result.data.emails.length > 0) {
            developerContacts = result.data.emails as Contact[];
            stats.hunterSuccesses++;
            logger.info(
              `✓ Found ${developerContacts.length} contacts for developer via Hunter.io`,
            );
          } else {
            logger.warn(`✗ No contacts found for developer via Hunter.io`);
            failedCompanies.push({
              name: developerName.trim(),
              role: "developer",
            });
          }
        } catch (error: any) {
          logger.error(
            `Failed to search Hunter.io for developer:`,
            error.message,
          );
          failedCompanies.push({
            name: developerName.trim(),
            role: "developer",
          });
        }
      }

      // 2. Claude fallback for failed companies
      if (failedCompanies.length > 0) {
        logger.info(
          `\n--- Phase 2: Claude AI Fallback (${failedCompanies.length} companies) ---`,
        );

        for (const { name, role } of failedCompanies) {
          try {
            logger.info(`Running Claude search for ${role}: "${name}"`);

            // Add delay between Claude calls to avoid rate limits
            if (stats.claudeCallsMade > 0) {
              logger.info(
                `Waiting ${config.claudeRequestDelay}ms before next Claude API call...`,
              );
              await new Promise((resolve) =>
                setTimeout(resolve, config.claudeRequestDelay),
              );
            }

            const prompt = buildEmailSearchPrompt(
              role === "owner"
                ? {
                    ownerCompany: name,
                    propertyName: propertyName,
                    location: location,
                  }
                : {
                    developerCompany: name,
                    propertyName: propertyName,
                    location: location,
                  },
            );

            const claudeResponse =
              await anthropicService.sendMessageWithWebSearch({
                message: prompt,
              });

            stats.claudeCallsMade++;

            let emailsFromClaude: string[] = [];
            try {
              const parsed = parseClaudeJSON(claudeResponse);
              emailsFromClaude = parsed.emails || [];
              logger.info(`Claude found ${emailsFromClaude.length} emails`);
            } catch (parseError) {
              logger.error("Failed to parse Claude JSON response:", parseError);
              logger.debug("Raw response:", claudeResponse);
            }

            if (emailsFromClaude.length === 0) {
              logger.warn(`Claude did not find any emails for ${role}`);
              continue;
            }

            const domains = new Set<string>();
            for (const email of emailsFromClaude) {
              const domain = extractDomain(email);
              if (domain) {
                domains.add(domain);
              }
            }

            logger.info(
              `Extracted ${domains.size} unique domains from Claude emails`,
            );

            // 3. Hunter.io domain searches
            logger.info(`--- Phase 3: Hunter.io Domain Search ---`);
            const contactsFromDomains: Contact[] = [];
            let source: "hunter_domain" | "claude_direct" = "hunter_domain";

            for (const domain of domains) {
              try {
                logger.info(`Searching Hunter.io for domain: "${domain}"`);
                let result = await hunterService.domainSearch({
                  domain: domain,
                  job_titles: config.jobTitleMainKeywords,
                });

                if (result.data.emails.length < 2) {
                  logger.info(
                    `Only ${result.data.emails.length} contact(s) found, retrying without job title filters...`,
                  );
                  stats.retriesWithoutJobTitles++;
                  result = await hunterService.domainSearch({
                    domain: domain,
                  });
                }

                if (result.data.emails.length > 0) {
                  contactsFromDomains.push(
                    ...(result.data.emails as Contact[]),
                  );
                  logger.info(
                    `✓ Found ${result.data.emails.length} contacts for domain ${domain}`,
                  );
                }
              } catch (error: any) {
                logger.error(
                  `Failed to search domain ${domain}:`,
                  error.message,
                );
              }
            }

            // 4. Fallback to Claude emails if Hunter.io domain search failed
            if (contactsFromDomains.length === 0) {
              logger.warn(
                `Hunter.io domain search returned no results, using Claude emails directly`,
              );
              contactsFromDomains.push(
                ...emailsFromClaude.map(convertToContact),
              );
              source = "claude_direct";
            }

            if (role === "owner") {
              ownerContacts = contactsFromDomains;
              ownerSource = source;
            } else {
              developerContacts = contactsFromDomains;
              developerSource = source;
            }
          } catch (error: any) {
            logger.error(`Claude fallback failed for ${role}:`, error.message);
          }
        }
      }

      ownerContacts = deduplicateContacts(ownerContacts);
      developerContacts = deduplicateContacts(developerContacts);

      logger.info(`\n--- Final Results for Row ${i + 1} ---`);
      if (ownerName) {
        console.log(`\n📋 Owner Company: ${ownerName}`);
        if (ownerContacts.length > 0) {
          console.log(`   ✓ ${ownerContacts.length} contacts found:`);
          ownerContacts.forEach((contact) => {
            console.log(
              `      - ${contact.value} ${contact.position ? `(${contact.position})` : ""}`,
            );
          });
        } else {
          console.log(`   ✗ No contacts found`);
        }
      }

      if (developerName && !areSameCompany(developerName, ownerName)) {
        console.log(`\n📋 Developer Company: ${developerName}`);
        if (developerContacts.length > 0) {
          console.log(`   ✓ ${developerContacts.length} contacts found:`);
          developerContacts.forEach((contact) => {
            console.log(
              `      - ${contact.value} ${contact.position ? `(${contact.position})` : ""}`,
            );
          });
        } else {
          console.log(`   ✗ No contacts found`);
        }
      }

      results.push({
        row: i + 1,
        propertyName: propertyName || "N/A",
        location: location || "N/A",
        owner: ownerName
          ? {
              companyName: ownerName,
              contacts: ownerContacts,
              source: ownerSource,
            }
          : null,
        developer:
          developerName && !areSameCompany(developerName, ownerName)
            ? {
                companyName: developerName,
                contacts: developerContacts,
                source: developerSource,
              }
            : null,
      });
    }
  } catch (error) {
    logger.error("An error occurred:", error);
    process.exit(1);
  } finally {
    const endTime = performance.now();
    const executionTime = ((endTime - startTime) / 1000).toFixed(2);

    try {
      outputService.saveResults(results, inputFile, executionTime, stats);
    } catch (writeError) {
      logger.error("Failed to write results to file:", writeError);
    }

    logger.info(`Execution time: ${executionTime}s`);
  }
}

main();
