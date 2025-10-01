import { ScraperConfig } from "../types";
import { logger } from "../utils/logger";

export class AIService {
  private provider: "anthropic" | "openai";
  private apiKey: string;
  private model: string;

  constructor(config: ScraperConfig) {
    this.provider = config.provider || "anthropic";
    this.apiKey = config.apiKey || "";
    this.model =
      config.model ||
      (this.provider === "anthropic"
        ? "claude-3-5-haiku-20241022"
        : "gpt-4o-mini");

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
