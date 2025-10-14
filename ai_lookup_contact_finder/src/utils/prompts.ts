/**
 * Parameters for building email search prompt
 */
export interface EmailSearchPromptParams {
  ownerCompany?: string;
  developerCompany?: string;
  propertyName?: string;
  location?: string;
}

/**
 * Build a prompt for AI to search for contact emails
 * @param params - The company and property information
 * @returns Formatted prompt string
 */
export function buildEmailSearchPrompt(
  params: EmailSearchPromptParams,
): string {
  const { ownerCompany, developerCompany, propertyName, location } = params;

  // Build INPUT DATA section dynamically
  const inputDataLines: string[] = [];
  if (ownerCompany) {
    inputDataLines.push(`  * **Owner Company Name**: "${ownerCompany}"`);
  }
  if (developerCompany) {
    inputDataLines.push(`  * **Developer Company Name**: "${developerCompany}"`);
  }
  if (propertyName) {
    inputDataLines.push(`  * **Related Property**: "${propertyName}"`);
  }
  if (location) {
    inputDataLines.push(`  * **Location**: "${location}"`);
  }

  // Build search query examples for STRATEGY section
  const searchQueries: string[] = [];
  if (ownerCompany) {
    searchQueries.push(`      * \`${ownerCompany} email or contact\``);
  }
  if (developerCompany) {
    searchQueries.push(`      * \`${developerCompany} email or contact\``);
  }
  if (propertyName && location) {
    searchQueries.push(
      `      * \`${propertyName} ${location} developer contact email\``,
    );
  }

  const prompt = `### ROLE
You are an AI assistant specialized in web research and data extraction, with a focus on finding contact information.

### OBJECTIVE
Find publicly listed **full email addresses** for contacts associated with the **companies** and property provided below.

### INPUT DATA
${inputDataLines.join("\n")}

### STRATEGY
1.  **Prioritize Contact Search**: Your primary goal is to find credible, publicly listed email addresses for either company. Use targeted search queries for each entity, such as:
${searchQueries.join("\n")}
2.  **Extract Full Email Address**: When you find a potential email address on a reliable source (like a company website, project page, or business directory), extract the complete address (e.g., \`contact@examplecorp.com\`).
3.  **Verify the Source**: Ensure the website or document where you found the email is legitimately connected to the **owner, the developer, or the property itself**.
4.  **Cross-Reference**: Use property websites or public business filings as secondary sources to help find email addresses if direct searches fail.

### INSTRUCTIONS
1.  Follow the strategy to find and collect any relevant, full email addresses.
2.  The final output must be the **full email address(es)** as found.
3.  If no public email addresses can be found on credible sources, the result must be an empty list.
4.  Your output must be **only** the JSON object, without any additional text, comments, or markdown formatting.

### OUTPUT FORMAT
Your response must be a single, valid JSON object containing one key: \`"emails"\`. The value should be a list of strings, where each string is a full email address that was found.

**Example (if emails are found):**
\`\`\`json
{
  "emails": ["investors@cdrinvestors.com", "info@caliberrealty.com", "sales@theelkwoodaz.com"]
}
\`\`\`

**Example (if not found):**
\`\`\`json
{
  "emails": []
}
\`\`\``;

  return prompt;
}
