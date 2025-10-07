import { ScraperConfig, ScrapedData, RealEstateDevelopment } from "../types";
import { logger } from "../utils/logger";
import { navigationPrompts } from "../config/scraper.config";
import { AIService } from "../services/ai.service";
import { NavigationService } from "../services/navigation.service";
import { EnrichmentService } from "../services/enrichment.service";

export class Scraper {
  private config: ScraperConfig;
  private aiService: AIService;
  private navigationService: NavigationService;
  private enrichmentService: EnrichmentService;
  private visitedUrls: Set<string>;
  private urlQueue: string[];
  private allDevelopments: RealEstateDevelopment[];

  constructor(config: ScraperConfig) {
    this.config = config;
    this.aiService = new AIService(config);
    this.navigationService = new NavigationService(this.aiService);
    this.enrichmentService = new EnrichmentService(this.aiService, config.hunterApiKey);
    this.visitedUrls = new Set();
    this.urlQueue = [];
    this.allDevelopments = [];
  }

  async initialize(): Promise<void> {
    try {
      logger.info("Initializing Scraper");
      await this.navigationService.initialize(this.config.headless || true);
      logger.info("Scraper initialized successfully");
    } catch (error) {
      logger.error("Failed to initialize Scraper", error);
      throw error;
    }
  }

  async scrape(url: string, query: string): Promise<ScrapedData> {
    if (!this.validateUrl(url)) {
      throw new Error(`Invalid URL: ${url}`);
    }

    // Reset state for new scrape session
    this.visitedUrls.clear();
    this.urlQueue = [url];
    this.allDevelopments = [];

    logger.info(`Starting multi-step scraping for: ${query}`);

    let depth = 0;
    const maxDepth = 6; // Prevent infinite crawling

    while (this.urlQueue.length > 0 && depth < maxDepth) {
      const currentUrl = this.urlQueue.shift()!;

      if (this.visitedUrls.has(currentUrl)) {
        logger.debug(`Skipping already visited URL: ${currentUrl}`);
        continue;
      }

      this.visitedUrls.add(currentUrl);
      logger.info(`[Depth ${depth}] Scraping: ${currentUrl}`);

      try {
        const pageResult = await this.scrapePage(currentUrl, query);

        // Collect developments
        if (pageResult.developments && pageResult.developments.length > 0) {
          this.allDevelopments.push(...pageResult.developments);
          logger.info(
            `✓ Found ${pageResult.developments.length} developments on this page`,
          );
        }

        // Handle next action
        if (pageResult.nextAction) {
          logger.info(
            `Next action: ${pageResult.nextAction.type} - ${pageResult.nextAction.summary}`,
          );

          if (
            pageResult.nextAction.type === "CRAWL_LIST" &&
            pageResult.nextAction.urls.length > 0
          ) {
            // Add new URLs to queue (filter out already visited)
            const newUrls = pageResult.nextAction.urls.filter(
              (u) => !this.visitedUrls.has(u),
            );
            this.urlQueue.push(...newUrls);
            logger.info(`Added ${newUrls.length} new URLs to queue`);
          }
        }
      } catch (error) {
        logger.error(`Failed to scrape ${currentUrl}:`, error);
        // Continue with next URL instead of failing entirely
      }

      depth++;
    }

    logger.info(
      `Scraping complete. Total developments found: ${this.allDevelopments.length}`,
    );

    // Enrich contacts if enabled
    let finalDevelopments = this.allDevelopments;
    if (this.config.enableContactEnrichment !== false) {
      logger.info("Starting contact enrichment...");
      finalDevelopments = await this.enrichmentService.enrichAllDevelopments(
        this.allDevelopments
      );
    } else {
      logger.info("Contact enrichment disabled");
    }

    return {
      url,
      title: `Real Estate Developments: ${query}`,
      content: finalDevelopments,
      developments: finalDevelopments,
      timestamp: new Date(),
      metadata: {
        query,
        pagesVisited: this.visitedUrls.size,
        totalDevelopments: finalDevelopments.length,
        provider: this.config.provider,
        model: this.config.model,
        contactEnrichmentEnabled: this.config.enableContactEnrichment !== false,
      },
    };
  }

  private async scrapePage(url: string, query: string): Promise<ScrapedData> {
    return await this.retry(async () => {
      await this.navigationService.navigateTo(url);

      const cleanContent = await this.navigationService.getCleanContent(
        this.config.maxContentLength,
      );

      // Prepare data for AI with links included
      const pageData = {
        title: cleanContent.title,
        headings: cleanContent.headings,
        content: cleanContent.mainContent.slice(0, 5000), // Limit content to save tokens
        links: cleanContent.links.slice(0, 50).map((link) => ({
          text: link.text,
          url: link.href,
        })),
      };

      logger.debug("Sending content to AI for analysis", {
        url,
        contentLength: pageData.content.length,
        headingsCount: pageData.headings.length,
        linksCount: pageData.links.length,
      });

      logger.debug("Full page data being sent to AI:", {
        title: pageData.title,
        headings: pageData.headings.slice(0, 10),
        contentPreview: pageData.content.slice(0, 500),
        allLinks: pageData.links,
      });

      const extractedData = await this.aiService.analyzeContent(
        JSON.stringify(pageData),
        navigationPrompts.extractRealEstateData(url),
      );

      logger.debug("AI response received:", {
        hasDevelopments: extractedData.developments?.length > 0,
        developmentsCount: extractedData.developments?.length || 0,
        nextActionType: extractedData.nextAction?.type,
        nextActionUrls: extractedData.nextAction?.urls?.length || 0,
      });

      return {
        url,
        title: cleanContent.title,
        content: extractedData,
        developments: extractedData.developments || [],
        nextAction: extractedData.nextAction,
        timestamp: new Date(),
        metadata: {
          query,
        },
      };
    }, this.config.maxRetries || 3);
  }

  private async retry<T>(
    operation: () => Promise<T>,
    retries: number = 3,
  ): Promise<T> {
    let lastError: Error | null = null;

    for (let i = 0; i < retries; i++) {
      try {
        logger.debug(`Attempt ${i + 1} of ${retries}`);
        return await operation();
      } catch (error) {
        lastError = error as Error;
        logger.warn(`Attempt ${i + 1} failed: ${lastError.message}`);

        if (i < retries - 1) {
          const delay = Math.pow(2, i) * 1000;
          logger.debug(`Waiting ${delay}ms before retry`);
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }

    throw lastError || new Error("Operation failed after retries");
  }

  private validateUrl(url: string): boolean {
    try {
      new URL(url);
      return true;
    } catch {
      return false;
    }
  }

  async cleanup(): Promise<void> {
    await this.navigationService.cleanup();
  }
}
