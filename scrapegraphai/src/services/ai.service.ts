import { ScraperConfig } from "../types";
import { logger } from "../utils/logger";

export class AIService {
  private provider: "anthropic" | "openai";
  private apiKey: string;
  private model: string;
  private webSearchMaxUses: number;

  constructor(config: ScraperConfig) {
    this.provider = config.provider || "anthropic";
    this.apiKey = config.apiKey || "";
    this.model =
      config.model ||
      (this.provider === "anthropic"
        ? "claude-3-5-haiku-20241022"
        : "gpt-4o-mini");
    this.webSearchMaxUses = config.webSearchMaxUses || 3;

    if (!this.apiKey) {
      throw new Error(
        `${this.provider === "anthropic" ? "Anthropic" : "OpenAI"} API key is required`,
      );
    }
  }

  private extractJSON(text: string): string {
    // Remove markdown code blocks if present
    let cleaned = text.trim();

    // Remove ```json at the start
    if (cleaned.startsWith('```json')) {
      cleaned = cleaned.slice(7);
    } else if (cleaned.startsWith('```')) {
      cleaned = cleaned.slice(3);
    }

    // Remove ``` at the end
    if (cleaned.endsWith('```')) {
      cleaned = cleaned.slice(0, -3);
    }

    return cleaned.trim();
  }

  async analyzeContent(content: string, prompt: string): Promise<any> {
    try {
      logger.debug("Analyzing content with AI", {
        provider: this.provider,
        promptLength: prompt.length,
      });

      if (this.provider === "anthropic") {
        return await this.analyzeWithAnthropic(content, prompt);
      } else {
        return await this.analyzeWithOpenAI(content, prompt);
      }
    } catch (error) {
      logger.error("Failed to analyze content with AI:", error);
      logger.error("Was sending:", {content, prompt});
      throw error;
    }
  }

  private async analyzeWithAnthropic(
    content: string,
    prompt: string,
  ): Promise<any> {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 4096,
        system:
          "You are a web scraping assistant that analyzes web content and extracts structured data. Always return valid JSON without markdown code blocks.",
        messages: [
          {
            role: "user",
            content: `${prompt}\n\nContent to analyze:\n${content}\n\nIMPORTANT: Return ONLY the JSON object, without any markdown formatting or code blocks.`,
          },
        ],
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Anthropic API error: ${response.statusText} - ${errorText}`,
      );
    }

    const data = await response.json();
    const textContent = data.content[0].text;

    // Extract JSON from potential markdown wrapper
    const cleanedJSON = this.extractJSON(textContent);

    try {
      const result = JSON.parse(cleanedJSON);
      logger.debug("AI analysis complete", { resultKeys: Object.keys(result) });
      return result;
    } catch (parseError) {
      logger.error("Failed to parse JSON response:", {
        rawResponse: textContent,
        cleanedJSON,
        parseError
      });
      throw new Error(`JSON parsing failed: ${parseError.message}\nRaw response: ${textContent.slice(0, 200)}`);
    }
  }

  private async analyzeWithOpenAI(
    content: string,
    prompt: string,
  ): Promise<any> {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          {
            role: "system",
            content:
              "You are a web scraping assistant that analyzes web content and extracts structured data. Always return valid JSON without markdown code blocks.",
          },
          {
            role: "user",
            content: `${prompt}\n\nContent to analyze:\n${content}\n\nIMPORTANT: Return ONLY the JSON object, without any markdown formatting or code blocks.`,
          },
        ],
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `OpenAI API error: ${response.statusText} - ${errorText}`,
      );
    }

    const data = await response.json();
    const textContent = data.choices[0].message.content;

    // Extract JSON from potential markdown wrapper
    const cleanedJSON = this.extractJSON(textContent);

    try {
      const result = JSON.parse(cleanedJSON);
      logger.debug("AI analysis complete", { resultKeys: Object.keys(result) });
      return result;
    } catch (parseError) {
      logger.error("Failed to parse JSON response:", {
        rawResponse: textContent,
        cleanedJSON,
        parseError
      });
      throw new Error(`JSON parsing failed: ${parseError.message}\nRaw response: ${textContent.slice(0, 200)}`);
    }
  }

  async searchForContacts(development: any): Promise<any> {
    if (this.provider !== "anthropic") {
      logger.warn(
        "Web search is only available with Anthropic provider. Falling back to inference."
      );
      return null
    }

    try {
      logger.info(
        `Searching web for company info: ${development.projectName}`
      );

      const prompt = `Search the web and find company information for: "${development.projectName}" ${development.developer && development.developer !== 'Unknown' ? `by ${development.developer}` : ''} ${development.location ? `in ${development.location}` : ''}

YOUR GOAL: Find the company's official information to enable contact lookup.

FIND:
1. **Company website domain** (e.g., "acmecorp.com" - JUST the domain, no https://)
2. **Official company name** (especially if developer is "Unknown")
3. **Key people** with their full names and roles (e.g., Sales Director, Project Manager, CEO)
4. **LinkedIn company URL** (full URL)
5. **Any direct contact info found** (phones, emails, social media)

SEARCH STRATEGY:
- Search for the project website or developer website
- Look for "About" pages, "Contact" pages, "Team" pages
- Search LinkedIn for the company and key employees
- Search news articles about the project

RULES:
1. Domain MUST be just the domain name (e.g., "example.com" not "https://example.com")
2. For keyPeople, get FULL first and last names if possible
3. If developer is "Unknown", try to find the actual company name
4. NO placeholder text ("Not specified", "Unknown", etc.)
5. If you find NOTHING, return empty arrays/null values
6. For Website contacts, include the FULL URL with https://

CRITICAL: Return ONLY the JSON object. NO explanatory text before or after. Start with { and end with }.

{
  "domain": "company-domain.com or null",
  "companyName": "Official Company Name or null",
  "keyPeople": [
    {
      "firstName": "John",
      "lastName": "Smith",
      "role": "Sales Director",
      "linkedInUrl": "https://linkedin.com/in/john-smith or null"
    }
  ],
  "linkedInCompanyUrl": "https://linkedin.com/company/... or null",
  "directContacts": [
    {
      "type": "Email|Phone|Website|LinkedIn|WhatsApp|Contact Form|Social Media",
      "value": "actual value (for Website type, use full URL with https://)",
      "name": "person name if known",
      "role": "person role if known",
      "certainty": "low|medium|high",
      "source": "url where found"
    }
  ]
}`;

      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 2048,
          system: "You must return ONLY valid JSON. No explanatory text before or after the JSON object.",
          messages: [
            {
              role: "user",
              content: prompt,
            },
          ],
          tools: [
            {
              type: "web_search_20250305",
              name: "web_search",
              max_uses: this.webSearchMaxUses,
            },
          ],
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        const error = new Error(
          `Anthropic API error: ${response.statusText} - ${errorText}`
        );
        // Preserve original error text for retry detection
        logger.error("API request failed:", error.message);
        throw error;
      }

      const data = await response.json();
      logger.debug("Web search response received:", {
        stopReason: data.stop_reason,
        contentBlocks: data.content?.length,
      });

      // Extract the final text response (after tool uses)
      let finalText = "";
      for (const block of data.content) {
        if (block.type === "text") {
          finalText += block.text + "\n";
        }
      }

      if (!finalText) {
        logger.warn("No text content in web search response");
        return { domain: null, companyName: null, keyPeople: [], linkedInCompanyUrl: null, directContacts: [] };
      }

      logger.debug("Extracted text from response:", {
        textLength: finalText.length,
        preview: finalText.slice(0, 200),
      });

      // Try to extract and parse JSON
      try {
        const cleanedJSON = this.extractJSON(finalText);
        logger.debug("Cleaned JSON:", {
          length: cleanedJSON.length,
          preview: cleanedJSON.slice(0, 200),
        });

        const result = JSON.parse(cleanedJSON);
        logger.info(
          `✓ AI research complete. Domain: ${result.domain || 'none'}, People: ${result.keyPeople?.length || 0}, Direct contacts: ${result.directContacts?.length || 0}`
        );

        return result;
      } catch (parseError) {
        logger.error("Failed to parse JSON from web search response:", {
          error: parseError.message,
          fullText: finalText,
          cleanedAttempt: this.extractJSON(finalText).slice(0, 500),
        });

        // Try to find JSON object in the text
        const jsonMatch = finalText.match(/\{[\s\S]*"domain"[\s\S]*\}/);
        if (jsonMatch) {
          try {
            const result = JSON.parse(jsonMatch[0]);
            logger.info(
              `✓ Recovered JSON from text. Domain: ${result.domain || 'none'}`
            );
            return result;
          } catch (e) {
            logger.error("Failed to parse recovered JSON:", e);
          }
        }

        return { domain: null, companyName: null, keyPeople: [], linkedInCompanyUrl: null, directContacts: [] };
      }
    } catch (error) {
      logger.error("Failed to search for contacts:", error);
      return { domain: null, companyName: null, keyPeople: [], linkedInCompanyUrl: null, directContacts: [] };
    }
  }

  async generateNavigationPlan(
    currentUrl: string,
    targetData: string,
    pageData: {
      title: string;
      headings: string[];
      contentPreview: string;
      relevantLinks: Array<{ text: string; href: string; relevance: number }>;
    },
  ): Promise<any> {
    // If no relevant links found, return empty navigation plan
    if (pageData.relevantLinks.length === 0) {
      logger.warn('No relevant links found for navigation', { currentUrl, targetData });
      return {
        steps: [],
        reasoning: 'No relevant links found on this page matching the search criteria.'
      };
    }

    const prompt = `
      Current URL: ${currentUrl}
      Page Title: ${pageData.title}
      Target: Find ${targetData}

      Page Overview:
      - Main headings: ${pageData.headings.slice(0, 10).join(", ")}
      - Content preview (first 500 chars): ${pageData.contentPreview.slice(0, 500)}

      Most Relevant Links (top 10):
      ${pageData.relevantLinks
        .slice(0, 10)
        .map(
          (link, i) =>
            `${i + 1}. "${link.text}" -> ${link.href} (score: ${link.relevance})`,
        )
        .join("\n")}

      Create a navigation plan to find: "${targetData}"

      Return JSON with:
      {
        "steps": [
          {
            "action": "navigate",
            "url": "full URL to navigate to",
            "description": "Brief description",
            "confidence": 0-10
          }
        ],
        "reasoning": "Brief explanation"
      }

      IMPORTANT: Only return 1-3 steps maximum. Focus on the most relevant links.
    `;

    return this.analyzeContent(JSON.stringify(pageData), prompt);
  }
}
