import { ScraperConfig, ScrapedData } from '../types';
import { logger } from '../utils/logger';

export abstract class BaseScraper {
  protected config: ScraperConfig;

  constructor(config: ScraperConfig) {
    this.config = config;
  }

  abstract scrape(url: string, query: string): Promise<ScrapedData>;

  protected async retry<T>(
    operation: () => Promise<T>,
    retries: number = 3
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

    throw lastError || new Error('Operation failed after retries');
  }

  protected validateUrl(url: string): boolean {
    try {
      new URL(url);
      return true;
    } catch {
      return false;
    }
  }
}