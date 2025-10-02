import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { BrowserService } from '../services/browser.service.js';
import { logger } from '../utils/logger.js';

export class NavigationTool extends DynamicStructuredTool {
  constructor(private browserService: BrowserService) {
    super({
      name: 'navigate',
      description:
        'Navigates the browser by either going to a URL or clicking an element. ' +
        'Use this to follow links, click buttons, or navigate to specific pages. ' +
        'Provide either "url" to navigate to a new page, or "selector" to click an element.',
      schema: z.object({
        action: z.enum(['goto', 'click']).describe('The navigation action to perform'),
        url: z.string().optional().describe('URL to navigate to (for goto action)'),
        selector: z.string().optional().describe('CSS selector to click (for click action)'),
        reason: z.string().describe('Explanation of why this navigation is being performed'),
      }),
      func: async ({ action, url, selector, reason }) => {
        return JSON.stringify(await this.navigate(action, url, selector, reason));
      },
    });
  }

  private async navigate(
    action: 'goto' | 'click',
    url?: string,
    selector?: string,
    reason?: string
  ): Promise<{ success: boolean; message: string; currentUrl: string }> {
    logger.info(`Navigation action: ${action}`, { url, selector, reason });

    try {
      if (action === 'goto') {
        if (!url) {
          throw new Error('URL is required for goto action');
        }

        await this.browserService.navigateTo(url);
        const currentUrl = await this.browserService.getCurrentUrl();

        logger.info(`Successfully navigated to ${currentUrl}`);

        return {
          success: true,
          message: `Successfully navigated to ${url}`,
          currentUrl,
        };
      } else if (action === 'click') {
        if (!selector) {
          throw new Error('Selector is required for click action');
        }

        // Wait for the element to be present
        const exists = await this.browserService.waitForSelector(selector, 5000);

        if (!exists) {
          throw new Error(`Element with selector "${selector}" not found`);
        }

        await this.browserService.clickElement(selector);
        const currentUrl = await this.browserService.getCurrentUrl();

        logger.info(`Successfully clicked element: ${selector}`);

        return {
          success: true,
          message: `Successfully clicked element: ${selector}`,
          currentUrl,
        };
      }

      throw new Error(`Invalid action: ${action}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error(`Navigation failed: ${errorMessage}`);

      return {
        success: false,
        message: `Navigation failed: ${errorMessage}`,
        currentUrl: await this.browserService.getCurrentUrl().catch(() => 'unknown'),
      };
    }
  }
}