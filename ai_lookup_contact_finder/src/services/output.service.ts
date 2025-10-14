import fs from "fs";
import path from "path";
import { config } from "../config";
import { logger } from "../utils/logger";
import { Contact, CompanyResult, RowResult } from "../types/contact.types";

/**
 * Output file paths returned after saving
 */
interface OutputPaths {
  jsonPath: string;
  txtPath: string;
}

/**
 * Execution statistics for reporting
 */
export interface ExecutionStatistics {
  totalCompaniesSearched: number;
  hunterSuccesses: number;
  claudeCallsMade: number;
  retriesWithoutJobTitles: number;
}

/**
 * Service responsible for generating and saving output files
 */
export class OutputService {
  /**
   * Format a contact for text output with all available information
   */
  private formatContactLine(contact: Contact): string {
    const parts: string[] = [contact.value]; // Email address

    // Add name if available
    if (contact.first_name || contact.last_name) {
      const name = [contact.first_name, contact.last_name]
        .filter(Boolean)
        .join(" ");
      if (name) parts.push(name);
    }

    // Add position/title
    if (contact.position) parts.push(contact.position);

    // Add department
    if (contact.department) parts.push(contact.department);

    // Add phone number
    if (contact.phone_number) parts.push(contact.phone_number);

    // Add LinkedIn profile
    if (contact.linkedin) parts.push(`LinkedIn: ${contact.linkedin}`);

    // Add Twitter handle
    if (contact.twitter) parts.push(`Twitter: ${contact.twitter}`);

    return parts.join(" | ");
  }

  /**
   * Generate text output from results following the specified format
   */
  generateTextOutput(results: RowResult[]): string {
    // Calculate summary statistics
    let totalContacts = 0;
    let propertiesWithContacts = 0;
    let propertiesWithoutContacts = 0;

    for (const result of results) {
      let hasContacts = false;
      if (result.owner && result.owner.contacts.length > 0) {
        totalContacts += result.owner.contacts.length;
        hasContacts = true;
      }
      if (result.developer && result.developer.contacts.length > 0) {
        totalContacts += result.developer.contacts.length;
        hasContacts = true;
      }
      if (hasContacts) {
        propertiesWithContacts++;
      } else {
        propertiesWithoutContacts++;
      }
    }

    // Build summary section
    let textOutput = "=".repeat(60) + "\n";
    textOutput += "EXECUTION SUMMARY\n";
    textOutput += "=".repeat(60) + "\n\n";
    textOutput += `Total Properties Processed: ${results.length}\n`;
    textOutput += `Properties with Contacts Found: ${propertiesWithContacts}\n`;
    textOutput += `Properties with No Contacts: ${propertiesWithoutContacts}\n`;
    textOutput += `Total Contacts Found: ${totalContacts}\n\n`;
    textOutput += "=".repeat(60) + "\n\n";

    // Build detailed results
    for (const result of results) {
      textOutput += `${result.propertyName}\n\n`;

      if (result.owner) {
        textOutput += `==== ${result.owner.companyName} ====\n`;
        result.owner.contacts.forEach((contact) => {
          textOutput += `${this.formatContactLine(contact)}\n`;
        });
        textOutput += "\n";
      }

      if (result.developer) {
        textOutput += `==== ${result.developer.companyName} ====\n`;
        result.developer.contacts.forEach((contact) => {
          textOutput += `${this.formatContactLine(contact)}\n`;
        });
        textOutput += "\n";
      }

      textOutput += "#########\n\n";
    }

    return textOutput;
  }

  /**
   * Save results to JSON and TXT files
   * @returns Object containing paths to created files
   */
  saveResults(
    results: RowResult[],
    inputFile: string,
    executionTime: string,
    stats: ExecutionStatistics,
  ): OutputPaths {
    const timestamp = new Date().toISOString().replace(/:/g, "-").split(".")[0];

    // Ensure output directory exists
    if (!fs.existsSync(config.outputDir)) {
      fs.mkdirSync(config.outputDir, { recursive: true });
    }

    // Calculate derived statistics
    const executionTimeSeconds = parseFloat(executionTime);
    const averageTimePerRow =
      results.length > 0
        ? (executionTimeSeconds / results.length).toFixed(2)
        : "0.00";
    const hunterSuccessRate =
      stats.totalCompaniesSearched > 0
        ? (
            (stats.hunterSuccesses / stats.totalCompaniesSearched) *
            100
          ).toFixed(1)
        : "0.0";

    // Write JSON file
    const jsonFileName = `contacts_${timestamp}.json`;
    const jsonPath = path.join(config.outputDir, jsonFileName);
    const outputData = {
      metadata: {
        processedAt: new Date().toISOString(),
        inputFile: path.basename(inputFile),
        rowsProcessed: results.length,
        executionTime: `${executionTime}s`,
        averageTimePerRow: `${averageTimePerRow}s`,
        hunterSuccessRate: `${hunterSuccessRate}%`,
        totalCompaniesSearched: stats.totalCompaniesSearched,
        hunterSuccesses: stats.hunterSuccesses,
        claudeApiCalls: stats.claudeCallsMade,
        retriesWithoutJobTitles: stats.retriesWithoutJobTitles,
      },
      results: results,
    };
    fs.writeFileSync(jsonPath, JSON.stringify(outputData, null, 2), "utf-8");
    logger.info(`✓ JSON results saved to: ${jsonPath}`);

    // Write text file
    const txtFileName = `contacts_${timestamp}.txt`;
    const txtPath = path.join(config.outputDir, txtFileName);
    const textOutput = this.generateTextOutput(results);
    fs.writeFileSync(txtPath, textOutput, "utf-8");
    logger.info(`✓ Text output saved to: ${txtPath}`);

    return { jsonPath, txtPath };
  }
}
