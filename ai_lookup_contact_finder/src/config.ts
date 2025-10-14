import dotenv from "dotenv";
import path from "path";

dotenv.config();

export const config = {
  // Anthropic API Configuration
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || "",
  aiModel: process.env.AI_MODEL || "claude-sonnet-4-20250514",
  maxTokens: parseInt(process.env.MAX_TOKENS || "4096", 10),
  temperature: parseFloat(process.env.TEMPERATURE || "1.0"),

  // Web search configuration
  webSearchMaxUses: parseInt(process.env.WEB_SEARCH_MAX_USES || "5", 10),

  // Retry configuration (for rate limiting)
  maxRetries: parseInt(process.env.MAX_RETRIES || "8", 10),
  retryDelay: parseInt(process.env.RETRY_DELAY || "20000", 10),

  // Claude API rate limit management
  claudeRequestDelay: parseInt(process.env.CLAUDE_REQUEST_DELAY || "20000", 10), // Delay between Claude calls (ms)

  // Hunter.io API Configuration
  hunterApiKey: process.env.HUNTER_API_KEY || "",

  // Debug settings
  debugMode: process.env.DEBUG_MODE === "true",

  // Data processing settings
  maxRows: parseInt(process.env.MAX_ROWS || "5", 10),
  rowOffset: parseInt(process.env.ROW_OFFSET || "0", 10),
  jobTitleMainKeywords: "marketing,develop,sales,property,ceo,founder,coo",

  // Paths
  inputDir: path.join(process.cwd(), "input"),
  outputDir: path.join(process.cwd(), "output"),
};
