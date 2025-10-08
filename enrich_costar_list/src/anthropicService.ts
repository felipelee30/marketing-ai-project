import Anthropic from "@anthropic-ai/sdk";
import { PersonInfo } from "./types.js";

/**
 * Finds key people in marketing, sales, or leasing roles at a company using Claude AI
 * @param companyName - Name of the company
 * @param apiKey - Anthropic API key
 * @param model - Model to use (e.g., claude-sonnet-4-20250514)
 * @returns Array of person information
 */
export async function findKeyPeople(
  companyName: string,
  apiKey: string,
  model: string,
): Promise<PersonInfo[]> {
  const maxRetries = 3;
  let lastError: any = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      if (attempt === 1) {
        console.log(
          `    Finding key people at ${companyName} (using web search)...`,
        );
      } else {
        console.log(`    Retry attempt ${attempt}/${maxRetries}...`);
      }

      const anthropic = new Anthropic({
        apiKey: apiKey,
      });

      const prompt = `Search the web to find contact information for the real estate company: "${companyName}"

YOUR GOAL: Find up to 5 senior decision-makers in marketing, sales, property management, or business development roles at this company.

SEARCH STRATEGY:
1. Search for the company's official website
2. Look for "Team", "About Us", "Leadership", or "Contact" pages
3. Search the company's LinkedIn page for employees
4. Search for press releases or news articles mentioning company executives
5. Look for real estate industry directories or databases

TARGET ROLES (PRIORITY ORDER):
1. Head of Marketing
2. VP of Marketing
3. Marketing Manager
4. Marketing Director
5. Property Manager
6. Property Director
7. Business Director
8. Sales Director
9. Head of Sales
10. Head of Business Development
11. Designated Broker
12. Director of Development
13. Founder / CEO

IMPORTANT: Prioritize finding people with these titles, or very similar.

IMPORTANT RULES:
- ALWAYS return at least 1 person if you find ANY information
- Use full first and last names (not initials)
- Get specific job titles
- If you find generic "contact us" info without names, search deeper
- NO placeholder names like "John Doe" or "Contact Person"

CRITICAL: Return ONLY valid JSON. NO explanatory text before or after. Start with { and end with }.

{
  "people": [
    {
      "fullName": "First Last",
      "role": "Specific Job Title",
      "email": "email@company.com or null",
      "phone": "+1-234-567-8900 (MOBILE/CELL preferred) or null",
      "linkedinUrl": "https://linkedin.com/in/username or null"
    }
  ]
}

IMPORTANT FOR CONTACT INFO:
- Search for email addresses on company websites, team pages, contact pages
- Find LinkedIn profile URLs (use exact profile URL, not company page)
- If you cannot find email/phone/linkedin, return null for that field
- Do NOT guess or fabricate contact information

CRITICAL - PHONE NUMBER REQUIREMENTS:
- PRIORITIZE MOBILE/CELL phone numbers over office numbers
- Look for direct lines, personal numbers, or cell phones
- AVOID main office switchboard numbers or reception desk phones
- Search LinkedIn profiles, personal websites, or contact pages for mobile numbers
- If you only find an office main line, it's better than nothing, but mobile is strongly preferred
- Ideal sources: LinkedIn "Contact Info", personal business cards, direct contact pages

If after searching you find absolutely nothing, return: {"people": []}`;

      const message = await anthropic.messages.create({
        model: model,
        max_tokens: 4096,
        messages: [
          {
            role: "user",
            content: prompt,
          },
        ],
        tools: [
          {
            type: "web_search_20250305" as any,
            name: "web_search",
            max_uses: 5,
          },
        ],
      });

      // Extract text from response (handle multiple content blocks from tool uses)
      let responseText = "";
      for (const block of message.content) {
        if (block.type === "text") {
          responseText += block.text + "\n";
        }
      }

      if (!responseText.trim()) {
        console.log(`    No text response from AI`);
        return [];
      }

      console.log(`    AI Response: ${responseText.substring(0, 200)}...`);

      // Parse JSON response
      const parsed = parseAIResponse(responseText);

      if (parsed.people && parsed.people.length > 0) {
        console.log(`    Found ${parsed.people.length} potential contact(s)`);

        // Debug: Show what Claude found for each person
        const debugMode = process.env.DEBUG_MODE === "true";
        if (debugMode) {
          parsed.people.forEach((person, index) => {
            console.log(
              `      [${index + 1}] ${person.fullName} (${person.role})`,
            );
            if (person.email) console.log(`          Email: ${person.email} ✓`);
            if (person.phone) console.log(`          Phone: ${person.phone} ✓`);
            if (person.linkedinUrl)
              console.log(`          LinkedIn: ${person.linkedinUrl} ✓`);
            if (!person.email && !person.phone && !person.linkedinUrl) {
              console.log(`          No contact info found by Claude`);
            }
          });
        }

        return parsed.people;
      } else {
        console.log(`    No contacts found by AI`);
        return [];
      }
    } catch (error: any) {
      lastError = error;

      // Check if this is a rate limit error
      const isRateLimitError =
        error.status === 429 || error.error?.error?.type === "rate_limit_error";

      if (isRateLimitError && attempt < maxRetries) {
        console.log(`    ⚠ Rate limit exceeded. Waiting before retry...`);

        // Extract wait time from headers or use default
        let waitSeconds = 60; // Default wait time

        if (error.headers) {
          // Try to get retry-after header
          const retryAfter =
            error.headers.get?.("retry-after") || error.headers["retry-after"];
          if (retryAfter) {
            waitSeconds = parseInt(retryAfter);
          } else {
            // Try to get tokens reset time
            const tokensReset =
              error.headers.get?.("anthropic-ratelimit-input-tokens-reset") ||
              error.headers["anthropic-ratelimit-input-tokens-reset"];
            if (tokensReset) {
              // tokensReset is in RFC3339 format, calculate seconds until then
              const resetTime = new Date(tokensReset);
              const now = new Date();
              waitSeconds = Math.ceil(
                (resetTime.getTime() - now.getTime()) / 1000,
              );
            }
          }
        }

        // Add 5 second buffer
        waitSeconds = Math.max(waitSeconds + 5, 10);

        console.log(
          `    ⏳ Waiting ${waitSeconds} seconds for rate limit to reset...`,
        );
        await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
        continue; // Retry
      }

      // If not a rate limit error or max retries exceeded, log and return empty
      if (attempt === maxRetries) {
        console.error(
          `    Error calling Anthropic API (max retries exceeded):`,
          error.message || error,
        );
      } else {
        console.error(
          `    Error calling Anthropic API:`,
          error.message || error,
        );
      }
      return [];
    }
  }

  // If we get here, all retries failed
  console.error(
    `    All retry attempts failed. Last error:`,
    lastError?.message || lastError,
  );
  return [];
}

/**
 * Extracts JSON from text, removing markdown code blocks if present
 * @param text - Text that may contain JSON
 * @returns Cleaned JSON string
 */
function extractJSON(text: string): string {
  let cleaned = text.trim();

  // Remove ```json at the start
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.slice(7);
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.slice(3);
  }

  // Remove ``` at the end
  if (cleaned.endsWith("```")) {
    cleaned = cleaned.slice(0, -3);
  }

  return cleaned.trim();
}

/**
 * Parses the AI response text to extract person information
 * @param responseText - Raw response from AI
 * @returns Parsed response object
 */
function parseAIResponse(responseText: string): { people: PersonInfo[] } {
  try {
    // Clean and extract JSON
    const cleaned = extractJSON(responseText);

    // Try to find JSON in the response
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.warn("    No JSON found in AI response");
      return { people: [] };
    }

    const parsed = JSON.parse(jsonMatch[0]);

    // Validate structure
    if (!parsed.people || !Array.isArray(parsed.people)) {
      console.warn("    Invalid JSON structure in AI response");
      return { people: [] };
    }

    // Validate and clean each person entry
    const validPeople = parsed.people
      .filter((person: any) => {
        return (
          person.fullName &&
          person.role &&
          typeof person.fullName === "string" &&
          typeof person.role === "string" &&
          person.fullName.trim().length > 0
        );
      })
      .map((person: any) => {
        // Clean optional fields: convert "null" strings or null to undefined
        const cleanOptional = (value: any) => {
          if (
            !value ||
            value === "null" ||
            value === "N/A" ||
            value === "n/a"
          ) {
            return undefined;
          }
          return typeof value === "string" ? value.trim() : value;
        };

        return {
          fullName: person.fullName,
          role: person.role,
          email: cleanOptional(person.email),
          phone: cleanOptional(person.phone),
          linkedinUrl: cleanOptional(person.linkedinUrl),
        };
      });

    return { people: validPeople };
  } catch (error) {
    console.error("    Error parsing AI response:", error);
    return { people: [] };
  }
}

/**
 * Validates that a person's information looks legitimate
 * @param person - Person info object
 * @returns true if valid
 */
export function validatePersonInfo(person: PersonInfo): boolean {
  // Check for full name (should have at least 2 parts)
  const nameParts = person.fullName.trim().split(/\s+/);
  if (nameParts.length < 2) {
    return false;
  }

  // Check for role
  if (!person.role || person.role.trim().length === 0) {
    return false;
  }

  // Check for common placeholder/invalid names
  const lowerName = person.fullName.toLowerCase();
  const invalidNames = [
    "unknown",
    "n/a",
    "not available",
    "tbd",
    "john doe",
    "jane doe",
  ];
  if (invalidNames.some((invalid) => lowerName.includes(invalid))) {
    return false;
  }

  return true;
}
