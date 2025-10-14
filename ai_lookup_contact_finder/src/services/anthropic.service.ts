import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config";
import { logger } from "../utils/logger";

/**
 * Message parameter for sending to Claude
 */
export interface Message {
  role: "user" | "assistant";
  content: string;
}

/**
 * Parameters for sending a message to Claude
 */
export interface SendMessageParams {
  message: string;
  systemPrompt?: string;
  conversationHistory?: Message[];
  maxTokens?: number;
  temperature?: number;
}

/**
 * Web search tool configuration options
 */
export interface WebSearchOptions {
  maxUses?: number;
  allowedDomains?: string[];
}

/**
 * Service for interacting with Anthropic's Claude API
 */
export class AnthropicService {
  private client: Anthropic;

  constructor() {
    this.client = new Anthropic({
      apiKey: config.anthropicApiKey,
    });
  }

  /**
   * Execute an API call with retry logic for rate limiting
   * Uses constant delay between retries, honors Retry-After header
   * @param fn - The async function to execute
   * @param operationName - Name of the operation for logging
   * @returns The result of the function
   */
  private async executeWithRetry<T>(
    fn: () => Promise<T>,
    operationName: string,
  ): Promise<T> {
    let lastError: any;

    for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error: any) {
        lastError = error;

        const isRateLimitError =
          error.status === 429 ||
          error.error?.type === "rate_limit_error" ||
          (error.message && error.message.includes("429"));

        if (!isRateLimitError) {
          throw error;
        }

        if (attempt === config.maxRetries) {
          logger.error(
            `${operationName}: Rate limit exceeded after ${config.maxRetries} retries`,
          );
          throw error;
        }

        // Use constant delay, or Retry-After header if provided
        let delay = config.retryDelay;

        if (error.headers?.["retry-after"]) {
          const retryAfter = parseInt(error.headers["retry-after"], 10);
          if (!isNaN(retryAfter)) {
            delay = retryAfter * 1000; // Convert to milliseconds
          }
        }

        logger.warn(
          `${operationName}: Rate limit hit (attempt ${attempt + 1}/${config.maxRetries + 1}), retrying in ${delay}ms`,
        );

        // Wait before retrying
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    // This should never be reached, but TypeScript needs it
    throw lastError;
  }

  /**
   * Send a message to Claude and get a response
   * @param params - Message parameters
   * @returns Claude's response
   */
  async sendMessage(params: SendMessageParams): Promise<string> {
    logger.debug("Sending message to Claude API");

    return this.executeWithRetry(async () => {
      // Build messages array
      const messages: Anthropic.MessageParam[] = [
        ...(params.conversationHistory || []).map((msg) => ({
          role: msg.role,
          content: msg.content,
        })),
        {
          role: "user" as const,
          content: params.message,
        },
      ];

      // Create message request
      const response = await this.client.messages.create({
        model: config.aiModel,
        max_tokens: params.maxTokens || config.maxTokens,
        temperature: params.temperature ?? config.temperature,
        system: params.systemPrompt,
        messages,
      });

      logger.debug(
        `Claude API response received (${response.usage.input_tokens} input tokens, ${response.usage.output_tokens} output tokens)`,
      );

      // Extract text content from response
      const textContent = response.content
        .filter((block) => block.type === "text")
        .map((block) => (block as Anthropic.TextBlock).text)
        .join("\n");

      return textContent;
    }, "sendMessage");
  }

  /**
   * Send a message to Claude with web search enabled
   * Claude will automatically decide when to use web search based on the query
   * @param params - Message parameters
   * @param webSearchOptions - Web search configuration options
   * @returns Claude's response with potential web citations
   */
  async sendMessageWithWebSearch(
    params: SendMessageParams,
    webSearchOptions?: WebSearchOptions,
  ): Promise<string> {
    logger.debug("Sending message to Claude API with web search enabled");

    return this.executeWithRetry(async () => {
      // Build messages array
      const messages: Anthropic.MessageParam[] = [
        ...(params.conversationHistory || []).map((msg) => ({
          role: msg.role,
          content: msg.content,
        })),
        {
          role: "user" as const,
          content: params.message,
        },
      ];

      // Configure web search tool
      const webSearchTool: any = {
        type: "web_search_20250305",
        name: "web_search",
        max_uses: webSearchOptions?.maxUses || config.webSearchMaxUses,
      };

      // Add allowed domains if specified
      if (webSearchOptions?.allowedDomains) {
        webSearchTool.allowed_domains = webSearchOptions.allowedDomains;
      }

      // Create message request with web search tool
      const response = await this.client.messages.create({
        model: config.aiModel,
        max_tokens: params.maxTokens || config.maxTokens,
        temperature: params.temperature ?? config.temperature,
        system: params.systemPrompt,
        messages,
        tools: [webSearchTool],
      });

      logger.debug(
        `Claude API response received (${response.usage.input_tokens} input tokens, ${response.usage.output_tokens} output tokens)`,
      );

      // Extract text content from response
      const textContent = response.content
        .filter((block) => block.type === "text")
        .map((block) => (block as Anthropic.TextBlock).text)
        .join("\n");

      return textContent;
    }, "sendMessageWithWebSearch");
  }

  /**
   * Send a message to Claude and get a streaming response
   * @param params - Message parameters
   * @param onChunk - Callback for each text chunk
   */
  async sendMessageStream(
    params: SendMessageParams,
    onChunk: (text: string) => void,
  ): Promise<void> {
    logger.debug("Sending streaming message to Claude API");

    await this.executeWithRetry(async () => {
      // Build messages array
      const messages: Anthropic.MessageParam[] = [
        ...(params.conversationHistory || []).map((msg) => ({
          role: msg.role,
          content: msg.content,
        })),
        {
          role: "user" as const,
          content: params.message,
        },
      ];

      // Create streaming message request
      const stream = await this.client.messages.create({
        model: config.aiModel,
        max_tokens: params.maxTokens || config.maxTokens,
        temperature: params.temperature ?? config.temperature,
        system: params.systemPrompt,
        messages,
        stream: true,
      });

      // Process stream events
      for await (const event of stream) {
        if (
          event.type === "content_block_delta" &&
          event.delta.type === "text_delta"
        ) {
          onChunk(event.delta.text);
        }
      }

      logger.debug("Streaming response completed");
    }, "sendMessageStream");
  }
}
