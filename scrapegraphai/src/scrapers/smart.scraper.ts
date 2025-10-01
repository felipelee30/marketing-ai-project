import { BaseScraper } from "./base.scraper";
import { ScraperConfig, ScrapedData, NavigationTarget } from "../types";
import { logger } from "../utils/logger";
import { scraperConfig, navigationPrompts } from "../config/scraper.config";
import { AIService } from "../services/ai.service";
import { NavigationService } from "../services/navigation.service";

export class SmartNavigationScraper extends BaseScraper {
  private aiService: AIService;
  private navigationService: NavigationService;
  private scraperApiKey: string;
  private scraperModel: string;

  constructor(config: ScraperConfig) {
    super(config);
    this.aiService = new AIService(config.apiKey, config.model);
    this.navigationService = new NavigationService(this.aiService);
    this.scraperApiKey = config.apiKey!;
    this.scraperModel = config.model || "claude-3-5-haiku-20241022";
  }

  async initialize(): Promise<void> {
    try {
      logger.info("Initializing SmartNavigationScraper");

      await this.navigationService.initialize(this.config.headless || true);

      logger.info("SmartNavigationScraper initialized successfully");
    } catch (error) {
      logger.error("Failed to initialize SmartNavigationScraper", error);
      throw error;
    }
  }

  async scrape(url: string, query: string): Promise<ScrapedData> {
    if (!this.validateUrl(url)) {
      throw new Error(`Invalid URL: ${url}`);
    }

    return await this.retry(async () => {
      return await this.scrapeWithNavigation(url, query);
    }, this.config.maxRetries);
  }

  private async scrapeWithNavigation(
    url: string,
    query: string,
  ): Promise<ScrapedData> {
    logger.info(`Starting smart scraping for: ${query} on ${url}`);

    // Use Anthropic-powered navigation and scraping directly
    return await this.navigateAndScrape(url, query);
  }

  private async navigateAndScrape(
    url: string,
    query: string,
  ): Promise<ScrapedData> {
    logger.info("Starting navigation-based scraping");

    const target: NavigationTarget = {
      url,
      searchQuery: query,
      maxDepth: 3,
    };

    // Ensure browser is initialized
    await this.navigationService.initialize(this.config.headless || true);

    const navigationSteps =
      await this.navigationService.findNavigationPath(target);
    logger.debug(`Found ${navigationSteps.length} navigation steps`);

    const scrapedContent: any[] = [];

    for (const step of navigationSteps) {
      await this.navigationService.executeStep(step);
      const pageContent = await this.navigationService.getPageContent();

      const extractedData = await this.aiService.analyzeContent(
        pageContent,
        navigationPrompts.extractData(query),
      );

      scrapedContent.push({
        step: step.description,
        data: extractedData,
      });
    }

    return {
      url,
      title: `Results for: ${query}`,
      content: scrapedContent,
      timestamp: new Date(),
      metadata: {
        query,
        stepsExecuted: navigationSteps.length,
        navigationType: "ai-guided",
      },
    };
  }

  async findAndExtract(
    url: string,
    targetData: string,
    maxDepth: number = 3,
  ): Promise<any> {
    logger.info(`Finding and extracting: ${targetData} from ${url}`);

    await this.navigationService.initialize(this.config.headless || true);
    await this.navigationService.navigateTo(url);

    const visited = new Set<string>();
    const results: any[] = [];
    let currentDepth = 0;

    while (currentDepth < maxDepth) {
      const currentUrl = url;

      if (visited.has(currentUrl)) {
        continue;
      }

      visited.add(currentUrl);
      const pageContent = await this.navigationService.getPageContent();

      const analysis = await this.aiService.analyzeContent(
        pageContent,
        navigationPrompts.findLinks(targetData),
      );

      if (analysis.relevantData) {
        results.push(analysis.relevantData);
      }

      const links = await this.navigationService.extractLinks();
      const relevantLinks = links.filter((link) =>
        this.isLinkRelevant(link.text, targetData),
      );

      for (const link of relevantLinks.slice(0, 5)) {
        if (!visited.has(link.href)) {
          await this.navigationService.navigateTo(link.href);
          currentDepth++;
          break;
        }
      }

      if (relevantLinks.length === 0) {
        break;
      }
    }

    await this.cleanup();
    return results;
  }

  private isLinkRelevant(linkText: string, targetData: string): boolean {
    const keywords = targetData.toLowerCase().split(" ");
    const text = linkText.toLowerCase();
    return keywords.some((keyword) => text.includes(keyword));
  }

  async cleanup(): Promise<void> {
    await this.navigationService.cleanup();
  }
}
