import { chromium, Browser, Page, BrowserContext } from 'playwright';
import { logger } from '../utils/logger.js';
import { AgentConfig } from '../types/index.js';

export class BrowserService {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private config: AgentConfig;

  constructor(config: AgentConfig) {
    this.config = config;
  }

  async initialize(): Promise<void> {
    logger.info('Initializing browser service');

    this.browser = await chromium.launch({
      headless: this.config.browserHeadless,
      timeout: this.config.browserTimeout,
    });

    this.context = await this.browser.newContext({
      viewport: { width: 1920, height: 1080 },
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    });

    this.page = await this.context.newPage();

    // Set default timeout for all operations
    this.page.setDefaultTimeout(this.config.browserTimeout || 30000);

    logger.info('Browser service initialized');
  }

  async navigateTo(url: string): Promise<void> {
    if (!this.page) {
      throw new Error('Browser not initialized. Call initialize() first.');
    }

    logger.info(`Navigating to ${url}`);
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {
      logger.warn('Network idle timeout, continuing anyway');
    });
  }

  async clickElement(selector: string): Promise<void> {
    if (!this.page) {
      throw new Error('Browser not initialized. Call initialize() first.');
    }

    logger.info(`Clicking element: ${selector}`);
    await this.page.click(selector);
    await this.page.waitForLoadState('domcontentloaded');
  }

  async getPageContent(): Promise<string> {
    if (!this.page) {
      throw new Error('Browser not initialized. Call initialize() first.');
    }

    return await this.page.content();
  }

  async getPageTitle(): Promise<string> {
    if (!this.page) {
      throw new Error('Browser not initialized. Call initialize() first.');
    }

    return await this.page.title();
  }

  async getCurrentUrl(): Promise<string> {
    if (!this.page) {
      throw new Error('Browser not initialized. Call initialize() first.');
    }

    return this.page.url();
  }

  async scrollToBottom(): Promise<void> {
    if (!this.page) {
      throw new Error('Browser not initialized. Call initialize() first.');
    }

    await this.page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
    });

    await this.page.waitForTimeout(1000);
  }

  async waitForSelector(selector: string, timeout: number = 5000): Promise<boolean> {
    if (!this.page) {
      throw new Error('Browser not initialized. Call initialize() first.');
    }

    try {
      await this.page.waitForSelector(selector, { timeout });
      return true;
    } catch {
      return false;
    }
  }

  getPage(): Page | null {
    return this.page;
  }

  async cleanup(): Promise<void> {
    logger.info('Cleaning up browser service');

    if (this.page) {
      await this.page.close();
      this.page = null;
    }

    if (this.context) {
      await this.context.close();
      this.context = null;
    }

    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }

    logger.info('Browser service cleaned up');
  }
}