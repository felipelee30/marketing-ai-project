import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import * as cheerio from 'cheerio';
import { BrowserService } from '../services/browser.service.js';
import { logger } from '../utils/logger.js';
import { PageAnalysis, PageElement } from '../types/index.js';

export class PageAnalyzerTool extends DynamicStructuredTool {
  constructor(private browserService: BrowserService) {
    super({
      name: 'analyze_page',
      description:
        'Analyzes the current page and extracts all clickable elements (links, buttons), ' +
        'text content, and page structure. Use this to understand what navigation options ' +
        'are available on the current page.',
      schema: z.object({
        includeText: z.boolean().optional().describe('Whether to include full text content'),
      }),
      func: async ({ includeText = false }) => {
        return JSON.stringify(await this.analyzePage(includeText));
      },
    });
  }

  private async analyzePage(includeText: boolean): Promise<PageAnalysis> {
    logger.info('Analyzing current page');

    const html = await this.browserService.getPageContent();
    const title = await this.browserService.getPageTitle();
    const url = await this.browserService.getCurrentUrl();
    const $ = cheerio.load(html);

    const elements: PageElement[] = [];

    // Extract links
    $('a[href]').each((_, elem) => {
      const $elem = $(elem);
      const href = $elem.attr('href');
      const text = $elem.text().trim();

      if (href && text && text.length > 0 && text.length < 200) {
        elements.push({
          type: 'link',
          text,
          href,
          selector: this.generateSelector($, elem),
        });
      }
    });

    // Extract buttons
    $('button, input[type="button"], input[type="submit"]').each((_, elem) => {
      const $elem = $(elem);
      const text = $elem.text().trim() || $elem.attr('value') || $elem.attr('aria-label') || '';

      if (text && text.length > 0 && text.length < 200) {
        elements.push({
          type: 'button',
          text,
          selector: this.generateSelector($, elem),
        });
      }
    });

    // Extract main text content
    const textContent = includeText
      ? $('p, h1, h2, h3, h4, h5, h6, article, section')
          .map((_, elem) => $(elem).text().trim())
          .get()
          .filter((text) => text.length > 20)
          .join('\n')
          .slice(0, 5000) // Limit to 5000 chars
      : '';

    const analysis: PageAnalysis = {
      url,
      title,
      elements: elements.slice(0, 50), // Limit to top 50 elements
      textContent,
      metadata: {
        totalElements: elements.length,
        linksCount: elements.filter((e) => e.type === 'link').length,
        buttonsCount: elements.filter((e) => e.type === 'button').length,
      },
    };

    logger.info(`Page analysis complete: ${elements.length} elements found`);

    return analysis;
  }

  private generateSelector($: cheerio.CheerioAPI, elem: cheerio.Element): string {
    const $elem = $(elem);

    // Try ID first
    const id = $elem.attr('id');
    if (id) return `#${id}`;

    // Try unique class combination
    const classes = $elem.attr('class');
    if (classes) {
      const selector = `.${classes.split(' ').join('.')}`;
      if ($(selector).length === 1) return selector;
    }

    // Try data attributes
    const dataTestId = $elem.attr('data-testid') || $elem.attr('data-test');
    if (dataTestId) return `[data-testid="${dataTestId}"]`;

    // Fallback to text-based selector for links
    if (elem.name === 'a') {
      const text = $elem.text().trim();
      if (text.length < 50) {
        return `a:contains("${text.replace(/"/g, '\\"')}")`;
      }
    }

    // Last resort: nth-of-type
    const index = $elem.parent().children(elem.name).index(elem);
    return `${elem.name}:nth-of-type(${index + 1})`;
  }
}