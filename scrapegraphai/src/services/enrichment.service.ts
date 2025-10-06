import { RealEstateDevelopment, ContactInfo } from '../types';
import { AIService } from './ai.service';
import { logger } from '../utils/logger';

export class EnrichmentService {
  private aiService: AIService;

  constructor(aiService: AIService) {
    this.aiService = aiService;
  }

  async enrichDevelopment(
    development: RealEstateDevelopment,
    retryCount: number = 0
  ): Promise<RealEstateDevelopment> {
    const maxRetries = 3;

    try {
      logger.info(
        `Enriching contacts for: ${development.projectName}`
      );

      // Use web search to find contact information
      const result = await this.aiService.searchForContacts(development);

      // Validate and merge contacts
      const enrichedContacts = this.validateContacts(
        result?.contacts || []
      );

      logger.info(
        `✓ Enriched ${development.projectName} with ${enrichedContacts.length} contact(s)`
      );

      return {
        ...development,
        contacts: enrichedContacts,
      };
    } catch (error: any) {
      // Check if it's a rate limit error
      const isRateLimitError =
        error?.message?.includes('rate_limit_error') ||
        error?.message?.includes('Rate Limit') ||
        error?.message?.includes('Too Many Requests');

      // Check if it's a network error
      const isNetworkError =
        error?.message?.includes('fetch failed') ||
        error?.cause?.code === 'ETIMEDOUT' ||
        error?.cause?.code === 'ECONNREFUSED' ||
        error?.cause?.code === 'ECONNRESET' ||
        error?.code === 'ETIMEDOUT';

      const isRetryableError = isRateLimitError || isNetworkError;

      if (isRetryableError && retryCount < maxRetries) {
        const errorType = isRateLimitError ? 'Rate limit' : 'Network';
        const waitTime = Math.pow(2, retryCount) * 5000; // 5s, 10s, 20s
        logger.warn(
          `${errorType} error for ${development.projectName}. Waiting ${waitTime}ms before retry ${retryCount + 1}/${maxRetries}`
        );
        await this.delay(waitTime);
        return this.enrichDevelopment(development, retryCount + 1);
      }

      logger.error(
        `Failed to enrich ${development.projectName}:`,
        error
      );
      // Return original development if enrichment fails
      return development;
    }
  }

  async enrichAllDevelopments(
    developments: RealEstateDevelopment[]
  ): Promise<RealEstateDevelopment[]> {
    logger.info(
      `Starting contact enrichment for ${developments.length} development(s)`
    );

    const enrichedDevelopments: RealEstateDevelopment[] = [];

    for (let i = 0; i < developments.length; i++) {
      const development = developments[i];
      logger.info(`Processing ${i + 1}/${developments.length}: ${development.projectName}`);

      const enriched = await this.enrichDevelopment(development);
      enrichedDevelopments.push(enriched);

      // Longer delay to avoid rate limiting (10 seconds between requests)
      if (i < developments.length - 1) {
        logger.debug(`Waiting 10s before next enrichment...`);
        await this.delay(10000);
      }
    }

    const totalContacts = enrichedDevelopments.reduce(
      (sum, dev) => sum + dev.contacts.length,
      0
    );

    logger.info(
      `Contact enrichment complete. Total contacts added: ${totalContacts}`
    );

    return enrichedDevelopments;
  }

  private validateContacts(contacts: any[]): ContactInfo[] {
    // Strict whitelist of allowed contact types
    const VALID_TYPES = ['Email', 'Phone', 'LinkedIn', 'Website', 'WhatsApp', 'Contact Form', 'Social Media'];

    return contacts
      .filter((contact) => {
        // Ensure required fields exist
        if (!contact.type || !contact.value || !contact.certainty) {
          logger.warn('Invalid contact filtered out (missing fields):', contact);
          return false;
        }

        // STRICT: Reject any type not in whitelist
        if (!VALID_TYPES.includes(contact.type)) {
          logger.warn('Rejected contact with invalid type:', { type: contact.type, value: contact.value });
          return false;
        }

        // Validate certainty level
        if (!['low', 'medium', 'high'].includes(contact.certainty)) {
          logger.warn('Invalid certainty level:', contact);
          return false;
        }

        // Reject placeholder values
        const placeholders = ['not specified', 'unknown', 'n/a', 'not available', 'none', 'tbd'];
        const valueLower = contact.value.toLowerCase();
        if (placeholders.some(p => valueLower.includes(p))) {
          logger.warn('Rejected placeholder contact:', { type: contact.type, value: contact.value });
          return false;
        }

        // Validate based on type
        switch (contact.type) {
          case 'Email':
            if (!contact.value.includes('@') || !contact.value.includes('.')) {
              logger.warn('Rejected invalid email:', contact.value);
              return false;
            }
            break;

          case 'LinkedIn':
            if (!contact.value.startsWith('http')) {
              logger.warn('Rejected LinkedIn without URL:', contact.value);
              return false;
            }
            if (!contact.value.includes('linkedin.com')) {
              logger.warn('Rejected non-LinkedIn URL:', contact.value);
              return false;
            }
            break;

          case 'Website':
            if (!contact.value.startsWith('http') && !contact.value.includes('.')) {
              logger.warn('Rejected invalid website:', contact.value);
              return false;
            }
            break;

          case 'Phone':
          case 'WhatsApp':
            // Must contain digits and be reasonable length
            const digitsOnly = contact.value.replace(/\D/g, '');
            if (digitsOnly.length < 10) {
              logger.warn('Rejected too-short phone number:', contact.value);
              return false;
            }
            break;

          case 'Contact Form':
          case 'Social Media':
            // Must be a URL
            if (!contact.value.startsWith('http') && !contact.value.includes('.')) {
              logger.warn('Rejected invalid URL for contact form/social media:', contact.value);
              return false;
            }
            break;
        }

        return true;
      })
      .map((contact) => ({
        name: contact.name,
        role: contact.role,
        type: contact.type,
        value: contact.value,
        certainty: contact.certainty as 'low' | 'medium' | 'high',
        source: contact.source,
      }));
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
