#!/usr/bin/env node

import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { readXLSXFile, validatePropertyData } from "./fileReader.js";
import { getTargetCompanies } from "./companySelector.js";
import { findKeyPeople, validatePersonInfo } from "./anthropicService.js";
import { getContactInfo, delay, enrichEmailWithHunter, verifyEmail } from "./hunterService.js";
import {
  writeEnrichedJSON,
  generateTimestampedFilename,
} from "./fileWriter.js";
import {
  EnrichedProperty,
  PropertySummary,
  Contact,
  EnrichmentConfig,
  PropertyData,
} from "./types.js";

// Get __dirname equivalent in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: path.join(__dirname, "..", ".env") });

/**
 * Main enrichment process
 */
async function main() {
  console.log("=== CoStar Property Contact Enrichment ===\n");

  // Load configuration from environment
  const config: EnrichmentConfig = {
    inputDir: path.join(__dirname, "..", "input"),
    outputDir: path.join(__dirname, "..", "output"),
    maxRows: parseInt(process.env.MAX_ROWS || "10"), // Default to 10 for testing
    rowOffset: parseInt(process.env.ROW_OFFSET || "0"), // Default to 0 (start from first row)
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || "",
    anthropicModel: process.env.AI_MODEL || "claude-sonnet-4-20250514",
    hunterApiKey: process.env.HUNTER_API_KEY || "",
    enableEmailValidation: process.env.ENABLE_EMAIL_VALIDATION === "true",
    enableEmailEnrichment: process.env.ENABLE_EMAIL_ENRICHMENT === "true",
  };

  // Validate configuration
  if (!config.anthropicApiKey) {
    throw new Error("ANTHROPIC_API_KEY not found in .env file");
  }
  if (!config.hunterApiKey) {
    throw new Error("HUNTER_API_KEY not found in .env file");
  }

  const debugMode = process.env.DEBUG_MODE === 'true';

  console.log(`Configuration:`);
  console.log(`  Input Directory: ${config.inputDir}`);
  console.log(`  Output Directory: ${config.outputDir}`);
  console.log(`  Max Rows to Process: ${config.maxRows}`);
  console.log(`  Row Offset: ${config.rowOffset} (skip first ${config.rowOffset} rows)`);
  console.log(`  AI Model: ${config.anthropicModel}`);
  console.log(`  Web Search: Enabled (3 searches per company)`);
  console.log(`  Rate Limit Protection: 60s delay between properties`);
  console.log(`  Email Validation: ${config.enableEmailValidation ? 'Enabled' : 'Disabled'} (0.5 credits per email)`);
  console.log(`  Email Enrichment: ${config.enableEmailEnrichment ? 'Enabled' : 'Disabled'} (1 credit per email)`);
  console.log(`  Debug Mode: ${debugMode ? 'Enabled' : 'Disabled'}`);
  console.log();

  // Step 1: Read input file
  console.log("Step 1: Reading input file...");
  const properties = await readXLSXFile(config.inputDir, config.maxRows, config.rowOffset);
  console.log();

  // Step 2: Process each property
  console.log("Step 2: Processing properties...\n");
  const enrichedProperties: EnrichedProperty[] = [];
  let totalCreditsUsed = 0;

  for (let i = 0; i < properties.length; i++) {
    let propertyCredits = 0;
    const property = properties[i];
    console.log(
      `[${i + 1}/${properties.length}] Processing: ${property["Property Name"] || "Unknown"}`,
    );

    // Create property summary with essential fields
    const propertySummary: PropertySummary = {
      propertyAddress: property["Property Address"] || "",
      propertyName: property["Property Name"] || "",
      city: property["City"] || "",
      state: property["State"] || "",
      zip: property["Zip"] || "",
      buildingStatus: property["Building Status"] || "",
      yearBuilt: property["Year Built"] || 0,
      class: property["Class"] || "",
      units: property["Units"] || 0,
      ownerName: property["Owner Name"] || "",
      developerName: property["Developer Name"] || "",
      propertyManagerName: property["Property Manager Name"] || "",
    };

    // Initialize contacts array
    const contacts: Contact[] = [];

    // Validate property data
    if (!validatePropertyData(property)) {
      console.log("  Skipping: Invalid property data\n");
      enrichedProperties.push({ property: propertySummary, contacts });
      continue;
    }

    // Step 2a: Get all target companies (Owner + Developer)
    const targetCompanies = getTargetCompanies(property);
    if (targetCompanies.length === 0) {
      console.log("  Skipping: No valid companies found\n");
      enrichedProperties.push({ property: propertySummary, contacts });
      continue;
    }

    // Step 2b: Process each company
    for (let companyIndex = 0; companyIndex < targetCompanies.length; companyIndex++) {
      const selectedCompany = targetCompanies[companyIndex];

      console.log(`\n  [${companyIndex + 1}/${targetCompanies.length}] Processing company: ${selectedCompany.companyName} (${selectedCompany.source})`);

      // Find key people using AI
      const people = await findKeyPeople(
        selectedCompany.companyName,
        config.anthropicApiKey,
        config.anthropicModel,
      );

      if (people.length === 0) {
        console.log("  No contacts found by AI for this company");
        // Add delay before next company if not the last one
        if (companyIndex < targetCompanies.length - 1) {
          console.log(`  ⏳ Waiting 10 seconds before next company...`);
          await delay(10000);
        }
        continue;
      }

      // Step 2c: Get contact info for ALL people found by AI
      console.log(
        `  Found ${people.length} potential contact(s), enriching with Hunter.io...`,
      );

      for (const person of people) {
      if (!validatePersonInfo(person)) {
        console.log(`    Skipping invalid person: ${person.fullName}`);
        continue;
      }

      // Initialize contact data with Claude-found info
      let email = person.email || "";
      let phone = person.phone || "";
      let linkedinUrl = person.linkedinUrl || "";

      let contactCredits = 0;

      // Step 1: Handle email
      if (email && config.enableEmailValidation) {
        // Validate Claude-found email
        const validationResult = await verifyEmail(email, config.hunterApiKey);
        contactCredits += validationResult.creditsUsed;

        if (debugMode) {
          console.log(`      [Validation] Credits: ${validationResult.creditsUsed}`);
        }

        if (validationResult.data && !validationResult.data.valid) {
          console.log(`      ⚠ Claude-found email invalid, using Hunter.io Email Finder...`);
          email = ""; // Clear invalid email, will use Hunter Finder below
        }
      }

      // If no valid email yet, use Hunter.io Email Finder
      if (!email) {
        const contactInfoResult = await getContactInfo(
          person.fullName,
          selectedCompany.companyName,
          config.hunterApiKey,
        );

        contactCredits += contactInfoResult.creditsUsed;

        if (debugMode) {
          console.log(`      [Email Finder] Credits: ${contactInfoResult.creditsUsed}`);
        }

        if (contactInfoResult.data) {
          email = contactInfoResult.data.email || "";
          // Also get phone/linkedin from Email Finder if available
          phone = phone || contactInfoResult.data.phone || "";
          linkedinUrl = linkedinUrl || contactInfoResult.data.linkedinUrl || "";
        }
      }

      // Step 2: Enrich with Hunter.io Email Enrichment if enabled and we have email
      if (email && config.enableEmailEnrichment) {
        const enrichmentResult = await enrichEmailWithHunter(email, config.hunterApiKey);
        contactCredits += enrichmentResult.creditsUsed;

        if (debugMode) {
          console.log(`      [Enrichment] Credits: ${enrichmentResult.creditsUsed}`);
        }

        if (enrichmentResult.data) {
          // Prefer Hunter enrichment data over Claude-found data
          phone = enrichmentResult.data.phone || phone;
          linkedinUrl = enrichmentResult.data.linkedinUrl || linkedinUrl;
        }
      }

      propertyCredits += contactCredits;

      // Create contact object with all gathered data
      const contact: Contact = {
        fullName: person.fullName,
        role: person.role,
        email: email,
        phone: phone,
        linkedinUrl: linkedinUrl,
        companyName: selectedCompany.companyName,
        companySource: selectedCompany.source,
      };

      contacts.push(contact);

      // Log results
      const sources: string[] = [];
      if (email) sources.push(`email`);
      if (phone) sources.push(`phone`);
      if (linkedinUrl) sources.push(`LinkedIn`);

      if (sources.length > 0) {
        console.log(`    ✓ ${person.fullName} - ${sources.join(", ")}`);
      } else {
        console.log(`    ○ ${person.fullName} - no contact info found`);
      }

      // Log per-contact summary if debug mode
      if (debugMode) {
        console.log(`      [Contact Total] Credits: ${contactCredits}`);
      }

      // Add small delay between Hunter.io API calls to respect rate limits
      await delay(1000);
    }

      // Add delay before next company if not the last one
      if (companyIndex < targetCompanies.length - 1) {
        console.log(`  ⏳ Waiting 10 seconds before next company...`);
        await delay(10000);
      }
    }

    console.log(`\n  Total contacts added: ${contacts.length}`);
    console.log(`  Credits used for this property: ${propertyCredits.toFixed(1)}`);
    totalCreditsUsed += propertyCredits;
    console.log(`  Running total credits: ${totalCreditsUsed.toFixed(1)}\n`);

    enrichedProperties.push({ property: propertySummary, contacts });

    // Add delay between properties to avoid Anthropic rate limiting
    // Web searches consume many tokens, need longer delay
    if (i < properties.length - 1) {
      console.log(
        `  ⏳ Waiting 60 seconds before next property (rate limit protection)...`,
      );
      await delay(60000);
    }
  }

  // Step 3: Write output JSON file
  console.log("Step 3: Writing output file...");
  const outputFilename = generateTimestampedFilename(
    "enriched_properties",
    "json",
  );
  const outputPath = await writeEnrichedJSON(
    enrichedProperties,
    config.outputDir,
    outputFilename,
  );

  // Final summary
  const totalContacts = enrichedProperties.reduce(
    (sum, p) => sum + p.contacts.length,
    0,
  );
  const propertiesWithContacts = enrichedProperties.filter(
    (p) => p.contacts.length > 0,
  ).length;
  const contactsWithEmail = enrichedProperties.reduce(
    (sum, p) => sum + p.contacts.filter((c) => c.email !== "").length,
    0,
  );

  console.log("\n=== Enrichment Complete ===");
  console.log(`Total Properties: ${enrichedProperties.length}`);
  console.log(`Properties with Contacts: ${propertiesWithContacts}`);
  console.log(`Total Contacts Found: ${totalContacts}`);
  console.log(`Contacts with Email: ${contactsWithEmail}`);
  console.log(`\n=== Credit Usage Summary ===`);
  console.log(`Total Hunter.io Credits Used: ${totalCreditsUsed.toFixed(1)}`);
  console.log(`Average Credits per Property: ${(totalCreditsUsed / enrichedProperties.length).toFixed(1)}`);
  console.log(`\nOutput file: ${outputPath}`);
}

// Run main function
main().catch((error) => {
  console.error("\n❌ Error:", error.message);
  process.exit(1);
});
