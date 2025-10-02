import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import * as cheerio from 'cheerio';
import { BrowserService } from '../services/browser.service.js';
import { logger } from '../utils/logger.js';

export class ExtractorTool extends DynamicStructuredTool {
  constructor(private browserService: BrowserService) {
    super({
      name: 'extract_data',
      description:
        'Extracts structured data from the current page based on a query. ' +
        'Use this when you have found the target page and need to extract specific information. ' +
        'The tool will analyze the page content and extract relevant data matching the query.',
      schema: z.object({
        query: z.string().describe('What data to extract from the page'),
        selectors: z
          .array(z.string())
          .optional()
          .describe('Optional CSS selectors to focus extraction on specific areas'),
      }),
      func: async ({ query, selectors }) => {
        return JSON.stringify(await this.extractData(query, selectors));
      },
    });
  }

  private async extractData(
    query: string,
    selectors?: string[]
  ): Promise<{ success: boolean; data: unknown; metadata: Record<string, unknown> }> {
    logger.info('Extracting data from current page', { query, selectors });

    try {
      const html = await this.browserService.getPageContent();
      const title = await this.browserService.getPageTitle();
      const url = await this.browserService.getCurrentUrl();
      const $ = cheerio.load(html);

      let extractedData: unknown[] = [];

      if (selectors && selectors.length > 0) {
        // Extract data from specific selectors
        for (const selector of selectors) {
          $(selector).each((_, elem) => {
            const $elem = $(elem);
            extractedData.push({
              html: $elem.html(),
              text: $elem.text().trim(),
              attributes: $elem.attr(),
            });
          });
        }
      } else {
        // General extraction - get article/content sections
        const contentSelectors = [
          'article',
          '[role="article"]',
          '.article',
          '.content',
          'main',
          '.post',
          '.entry',
        ];

        for (const selector of contentSelectors) {
          if ($(selector).length > 0) {
            $(selector).each((_, elem) => {
              const $elem = $(elem);

              // Extract structured content
              const item: Record<string, unknown> = {
                text: $elem.text().trim().slice(0, 1000),
              };

              // Look for common patterns
              const heading = $elem.find('h1, h2, h3').first().text().trim();
              if (heading) item.title = heading;

              const link = $elem.find('a').first().attr('href');
              if (link) item.link = link;

              const date = $elem
                .find('time, .date, .published')
                .first()
                .text()
                .trim();
              if (date) item.date = date;

              const img = $elem.find('img').first().attr('src');
              if (img) item.image = img;

              if (Object.keys(item).length > 1) {
                extractedData.push(item);
              }
            });

            if (extractedData.length > 0) break;
          }
        }

        // Fallback: extract all meaningful text paragraphs
        if (extractedData.length === 0) {
          $('p, li, h1, h2, h3').each((_, elem) => {
            const text = $(elem).text().trim();
            if (text.length > 50) {
              extractedData.push({ text });
            }
          });
        }
      }

      logger.info(`Extracted ${extractedData.length} data items from page`);

      return {
        success: true,
        data: extractedData.slice(0, 20), // Limit to 20 items
        metadata: {
          url,
          title,
          itemsFound: extractedData.length,
          query,
        },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error(`Data extraction failed: ${errorMessage}`);

      return {
        success: false,
        data: null,
        metadata: {
          error: errorMessage,
          query,
        },
      };
    }
  }
}