import { PropertyData, SelectedCompany } from "./types.js";

/**
 * Selects the primary company to target based on priority order:
 * 1. Owner Name
 * 2. Developer Name
 * 3. Property Manager Name
 * 4. Marketing Company (inferred from property details)
 *
 * @param property - Property data object
 * @returns Selected company information or null if none found
 */
export function selectTargetCompany(
  property: PropertyData,
): SelectedCompany | null {
  // Priority 1: Owner
  const ownerName = cleanCompanyName(property["Owner Name"]);
  if (ownerName && isValidCompanyName(ownerName)) {
    console.log(`  Selected company: ${ownerName} (Owner)`);
    return {
      companyName: ownerName,
      source: "Owner",
    };
  }

  // Priority 2: Developer
  const developerName = cleanCompanyName(property["Developer Name"]);
  if (developerName && isValidCompanyName(developerName)) {
    console.log(`  Selected company: ${developerName} (Developer)`);
    return {
      companyName: developerName,
      source: "Developer",
    };
  }

  // Priority 3: Property Manager
  const propertyManagerName = cleanCompanyName(
    property["Property Manager Name"],
  );
  if (propertyManagerName && isValidCompanyName(propertyManagerName)) {
    console.log(
      `  Selected company: ${propertyManagerName} (Property Manager)`,
    );
    return {
      companyName: propertyManagerName,
      source: "Property Manager",
    };
  }

  // Priority 4: Infer marketing/leasing company
  const inferredCompany = inferMarketingCompany(property);
  if (inferredCompany) {
    console.log(
      `  Selected company: ${inferredCompany} (Marketing - Inferred)`,
    );
    return {
      companyName: inferredCompany,
      source: "Marketing (Inferred)",
    };
  }

  console.log("  No valid company found for this property");
  return null;
}

/**
 * Gets all target companies for a property (Owner and Developer only)
 * Returns an array to allow searching multiple companies per property
 *
 * @param property - Property data object
 * @returns Array of company information (max 2: Owner + Developer)
 */
export function getTargetCompanies(
  property: PropertyData,
): SelectedCompany[] {
  const companies: SelectedCompany[] = [];

  // Add Owner if valid
  const ownerName = cleanCompanyName(property["Owner Name"]);
  if (ownerName && isValidCompanyName(ownerName)) {
    companies.push({
      companyName: ownerName,
      source: "Owner",
    });
  }

  // Add Developer if valid
  const developerName = cleanCompanyName(property["Developer Name"]);
  if (developerName && isValidCompanyName(developerName)) {
    companies.push({
      companyName: developerName,
      source: "Developer",
    });
  }

  if (companies.length > 0) {
    console.log(`  Found ${companies.length} target company(ies): ${companies.map(c => `${c.companyName} (${c.source})`).join(", ")}`);
  } else {
    console.log("  No valid companies found for this property");
  }

  return companies;
}

/**
 * Cleans company name by removing extra whitespace and common suffixes
 * @param name - Raw company name
 * @returns Cleaned company name
 */
function cleanCompanyName(name: string | undefined | null): string {
  if (!name) return "";

  return name
    .toString()
    .trim()
    .replace(/\s+/g, " ") // Multiple spaces to single space
    .replace(/^[-,\s]+|[-,\s]+$/g, ""); // Remove leading/trailing punctuation
}

/**
 * Validates that a company name is legitimate (not just a person's name, "N/A", etc.)
 * @param name - Company name to validate
 * @returns true if valid company name
 */
function isValidCompanyName(name: string): boolean {
  console.log(`[isValidCompanyName] Input: "${name}"`);

  if (!name || name.length < 2) {
    console.log(`[isValidCompanyName] INVALID: Empty or too short (length: ${name?.length})`);
    return false;
  }

  // Convert to lowercase for comparison
  const lowerName = name.toLowerCase();
  console.log(`[isValidCompanyName] Lowercase: "${lowerName}"`);

  // Invalid patterns
  const invalidPatterns = [
    "n/a",
    "na",
    "none",
    "unknown",
    "tbd",
    "to be determined",
    "not available",
    "not disclosed",
    "confidential",
    "private",
  ];

  // Check if name matches any invalid pattern
  const matchedPattern = invalidPatterns.find((pattern) => {
    // Exact match first
    if (lowerName === pattern) return true;

    // Word boundary match - escape special regex chars and use word boundaries
    const escapedPattern = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escapedPattern}\\b`, 'i');
    return regex.test(name);
  });

  if (matchedPattern) {
    console.log(`[isValidCompanyName] INVALID: Matched pattern "${matchedPattern}"`);
    return false;
  }

  console.log(`[isValidCompanyName] VALID: Passed all checks`);
  return true;
}

/**
 * Checks if a name has typical company indicators
 * @param name - Company name
 * @returns true if has company indicators
 */
function hasCompanyIndicators(name: string): boolean {
  const companyIndicators = [
    "llc",
    "inc",
    "corp",
    "ltd",
    "limited",
    "company",
    "co.",
    "group",
    "partners",
    "properties",
    "real estate",
    "realty",
    "development",
    "management",
    "ventures",
    "holdings",
    "capital",
    "investments",
    "equity",
    "advisors",
    "enterprises",
  ];

  const lowerName = name.toLowerCase();
  return companyIndicators.some((indicator) => lowerName.includes(indicator));
}

/**
 * Attempts to infer a marketing/leasing company from property details
 * This is a simple heuristic - in reality, you might want to use web search or a more sophisticated method
 *
 * @param property - Property data
 * @returns Inferred company name or null
 */
function inferMarketingCompany(property: PropertyData): string | null {
  // Strategy 1: Look for company names in sales contact field
  const salesContact = cleanCompanyName(property["Sales Contact"]);
  if (salesContact && isValidCompanyName(salesContact)) {
    return salesContact;
  }

  // Strategy 2: For larger apartment complexes, try to infer from property name
  // Many large properties are managed by companies with similar names
  const propertyName = property["Property Name"];
  const units = parseInt(property["Units"]?.toString() || "0");

  // If it's a large complex (100+ units), the property name might indicate the management company
  if (units >= 100 && propertyName && hasCompanyIndicators(propertyName)) {
    return propertyName;
  }

  // Strategy 3: Could implement web search here to find marketing company
  // For now, return null if we can't infer
  return null;
}

/**
 * Generates a search query for finding a marketing company (for future web search implementation)
 * @param property - Property data
 * @returns Search query string
 */
export function generateMarketingCompanySearchQuery(
  property: PropertyData,
): string {
  const propertyName = property["Property Name"];
  const city = property["City"];
  const state = property["State"];

  return `${propertyName} ${city} ${state} apartment marketing leasing company`;
}
