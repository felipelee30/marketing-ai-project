import { chromium, Browser, Page } from 'playwright';
import { logger } from '../utils/logger';
import { NavigationStep, NavigationTarget } from '../types';
import { AIService } from './ai.service';

export class NavigationService {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private aiService: AIService;

  constructor(aiService: AIService) {
    this.aiService = aiService;
  }

  async initialize(headless: boolean = true): Promise<void> {
    // Clean up existing browser if any
    if (this.browser || this.page) {
      await this.cleanup();
    }

    try {
      logger.info('Initializing browser');
      this.browser = await chromium.launch({ headless });
      this.page = await this.browser.newPage();
      logger.info('Browser initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize browser', error);
      throw error;
    }
  }

  async navigateTo(url: string): Promise<void> {
    if (!this.page) {
      throw new Error('Browser not initialized');
    }

    logger.info(`Navigating to ${url}`);
    await this.page.goto(url, {
      waitUntil: 'load',
      timeout: 60000
    });

    // Additional wait for dynamic content to load
    await this.page.waitForTimeout(3000);
  }

  async getPageContent(): Promise<string> {
    if (!this.page) {
      throw new Error('Browser not initialized');
    }

    return await this.page.content();
  }

  async getCleanContent(maxLength: number = 15000): Promise<{
    title: string;
    headings: string[];
    mainContent: string;
    links: Array<{ text: string; href: string }>;
    truncated: boolean;
  }> {
    if (!this.page) {
      throw new Error('Browser not initialized');
    }

    const data = await this.page.evaluate((maxLen) => {
      // Remove unwanted elements
      const unwantedSelectors = [
        'script', 'style', 'svg', 'iframe', 'noscript',
        '[style*="display: none"]', '[style*="visibility: hidden"]',
        '.ad', '.advertisement', '#cookie-banner', '.social-share'
      ];

      unwantedSelectors.forEach(selector => {
        document.querySelectorAll(selector).forEach(el => el.remove());
      });

      // Extract title
      const title = document.title || '';

      // Extract headings
      const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
        .map(h => h.textContent?.trim())
        .filter(Boolean)
        .slice(0, 20); // Limit to 20 headings

      // Extract main content - prioritize semantic HTML
      const contentSelectors = ['main', 'article', '[role="main"]', '.content', '#content'];
      let mainElement: Element | null = null;

      for (const selector of contentSelectors) {
        mainElement = document.querySelector(selector);
        if (mainElement) break;
      }

      // If no semantic container found, use body
      const contentElement = mainElement || document.body;

      // Get visible text content
      let mainContent = '';
      const textNodes = contentElement.querySelectorAll('p, li, article, section');
      textNodes.forEach(node => {
        const text = node.textContent?.trim();
        if (text && text.length > 20) { // Skip very short text
          mainContent += text + '\n\n';
        }
      });

      // If still no content, get all text
      if (!mainContent.trim()) {
        mainContent = contentElement.textContent?.trim() || '';
      }

      // Truncate if needed
      let truncated = false;
      if (mainContent.length > maxLen) {
        // Find last sentence boundary before maxLen
        const truncateAt = mainContent.lastIndexOf('.', maxLen);
        mainContent = mainContent.slice(0, truncateAt > 0 ? truncateAt + 1 : maxLen);
        truncated = true;
      }

      // Extract links - prioritize article/news links
      const allLinks = Array.from(document.querySelectorAll('a[href]'))
        .map(a => ({
          text: (a.textContent?.trim() || '').slice(0, 100),
          href: (a as HTMLAnchorElement).href
        }))
        .filter(link =>
          link.text.length > 0 &&
          link.href.length > 0 &&
          !link.href.startsWith('javascript:') &&
          !link.href.startsWith('#')
        );

      // Separate article links from other links
      const articleLinks = allLinks.filter(link =>
        link.href.includes('/news/') ||
        link.href.includes('/article/') ||
        link.href.includes('/post/') ||
        link.href.includes('/blog/') ||
        link.href.includes('/projects/') ||
        link.href.includes('/development/')
      );

      const otherLinks = allLinks.filter(link =>
        !link.href.includes('/news/') &&
        !link.href.includes('/article/') &&
        !link.href.includes('/post/') &&
        !link.href.includes('/blog/') &&
        !link.href.includes('/projects/') &&
        !link.href.includes('/development/')
      );

      // Prioritize article links and limit total
      const links = [
        ...articleLinks.slice(0, 50),  // First 50 article links
        ...otherLinks.slice(0, 20)     // Then 20 other links
      ];

      return {
        title,
        headings: headings as string[],
        mainContent,
        links,
        truncated
      };
    }, maxLength);

    logger.debug('Extracted clean content', {
      contentLength: data.mainContent.length,
      headingsCount: data.headings.length,
      linksCount: data.links.length,
      truncated: data.truncated
    });

    return data;
  }

  async executeStep(step: NavigationStep): Promise<void> {
    if (!this.page) {
      throw new Error('Browser not initialized');
    }

    logger.debug('Executing navigation step', step);

    switch (step.action) {
      case 'click':
        if (step.selector) {
          await this.page.click(step.selector);
          await this.page.waitForLoadState('networkidle');
        }
        break;

      case 'navigate':
        if (step.url) {
          await this.navigateTo(step.url);
        }
        break;

      case 'scroll':
        await this.page.evaluate(() => window.scrollBy(0, window.innerHeight));
        break;

      case 'wait':
        await this.page.waitForTimeout(2000);
        break;
    }
  }

  async findNavigationPath(target: NavigationTarget, maxContentLength?: number): Promise<NavigationStep[]> {
    if (!this.page) {
      throw new Error('Browser not initialized');
    }

    await this.navigateTo(target.url);
    const cleanContent = await this.getCleanContent(maxContentLength);

    // Filter relevant links
    const relevantLinks = this.extractRelevantLinks(
      cleanContent.links,
      target.searchQuery,
      20
    );

    const navigationPlan = await this.aiService.generateNavigationPlan(
      target.url,
      target.searchQuery,
      {
        title: cleanContent.title,
        headings: cleanContent.headings,
        contentPreview: cleanContent.mainContent.slice(0, 2000), // First 2000 chars for context
        relevantLinks: relevantLinks
      }
    );

    return navigationPlan.steps;
  }

  async extractLinks(): Promise<Array<{ text: string; href: string }>> {
    if (!this.page) {
      throw new Error('Browser not initialized');
    }

    return await this.page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a'));
      return links
        .filter((link) => link.href && link.textContent)
        .map((link) => ({
          text: link.textContent?.trim() || '',
          href: link.href,
        }));
    });
  }

  extractRelevantLinks(
    links: Array<{ text: string; href: string }>,
    searchQuery: string,
    maxLinks: number = 20
  ): Array<{ text: string; href: string; relevance: number }> {
    // Extract keywords, filtering out common words and keeping words > 3 chars
    const stopWords = ['find', 'search', 'look', 'get', 'the', 'and', 'for', 'with', 'this', 'that'];
    const keywords = searchQuery
      .toLowerCase()
      .split(/\s+/)
      .filter(k => k.length > 3 && !stopWords.includes(k));

    logger.debug('Extracting relevant links', {
      searchQuery,
      keywords,
      totalLinks: links.length
    });

    // Score each link based on keyword matches
    const scoredLinks = links.map(link => {
      const text = link.text.toLowerCase();
      const href = link.href.toLowerCase();

      let relevance = 0;

      // Higher score for matches in link text
      keywords.forEach(keyword => {
        if (text.includes(keyword)) relevance += 3;
        if (href.includes(keyword)) relevance += 1;
      });

      // Boost for common news/article patterns
      if (href.includes('/news/') || href.includes('/article/') ||
          href.includes('/post/') || href.includes('/blog/') ||
          href.includes('/projects/') || href.includes('/development/')) {
        relevance += 2;
      }

      // Give some relevance to any non-nav link if we have no matches
      if (relevance === 0 && text.length > 10) {
        relevance = 1;
      }

      // Penalize common navigation links
      const navPatterns = ['about', 'contact', 'login', 'register', 'home', 'subscribe', 'sign in', 'sign up'];
      if (navPatterns.some(pattern => text.includes(pattern) || href.includes(pattern))) {
        relevance -= 5;
      }

      return { ...link, relevance };
    });

    // Sort by relevance and return top N
    const filtered = scoredLinks
      .filter(link => link.relevance > 0)
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, maxLinks);

    logger.debug('Relevant links extracted', {
      foundLinks: filtered.length,
      topScores: filtered.slice(0, 5).map(l => ({ text: l.text.slice(0, 50), relevance: l.relevance }))
    });

    return filtered;
  }

  async cleanup(): Promise<void> {
    if (this.page) {
      await this.page.close();
    }
    if (this.browser) {
      await this.browser.close();
    }
    logger.info('Browser cleanup completed');
  }
}