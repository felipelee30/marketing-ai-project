import { RealEstateDevelopment, ContactInfo } from '../types';
import { AIService } from './ai.service';
import { logger } from '../utils/logger';

interface HunterDomainSearchResult {
  data: {
    domain: string;
    emails: Array<{
      value: string;
      type: string;
      confidence: number;
      first_name?: string;
      last_name?: string;
      position?: string;
      department?: string;
      linkedin?: string;
      sources?: Array<{ uri: string }>;
    }>;
  };
}

interface HunterEmailFinderResult {
  data: {
    email: string | null;
    score: number;
    first_name: string;
    last_name: string;
    position?: string;
    linkedin?: string;
    sources?: Array<{ uri: string }>;
  };
}

export class EnrichmentService {
  private aiService: AIService;
  private hunterApiKey: string;

  constructor(aiService: AIService, hunterApiKey?: string) {
    this.aiService = aiService;
    this.hunterApiKey = hunterApiKey || '';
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

      // Step 1: AI Research - Find domain and key people
      const aiResearch = await this.aiService.searchForContacts(development);

      if (!aiResearch) {
        logger.warn(`AI research returned null for ${development.projectName}`);
        return development;
      }

      logger.debug('AI research results:', {
        domain: aiResearch.domain,
        keyPeopleCount: aiResearch.keyPeople?.length || 0,
        directContactsCount: aiResearch.directContacts?.length || 0,
      });

      // Collect all contacts
      let allContacts: ContactInfo[] = [];

      // Add direct contacts found by AI
      if (aiResearch.directContacts && aiResearch.directContacts.length > 0) {
        const directContacts = aiResearch.directContacts.map((contact: any) => ({
          name: contact.name,
          role: contact.role,
          type: contact.type,
          value: contact.value,
          certainty: contact.certainty as 'low' | 'medium' | 'high',
          source: contact.source,
        }));
        allContacts.push(...directContacts);
        logger.info(`Added ${directContacts.length} direct contact(s) from AI research`);
      }

      // Add LinkedIn company URL if found
      if (aiResearch.linkedInCompanyUrl) {
        allContacts.push({
          type: 'LinkedIn',
          value: aiResearch.linkedInCompanyUrl,
          certainty: 'high',
          source: 'AI research',
        });
      }

      // Step 2: Hunter.io Lookup - Get verified emails
      if (this.hunterApiKey && aiResearch.domain) {
        logger.info(`Using Hunter.io to find emails at domain: ${aiResearch.domain}`);

        try {
          const hunterContacts = await this.hunterLookup(
            aiResearch.domain,
            aiResearch.keyPeople || []
          );

          if (hunterContacts.length > 0) {
            allContacts.push(...hunterContacts);
            logger.info(`Added ${hunterContacts.length} contact(s) from Hunter.io`);
          }
        } catch (hunterError: any) {
          logger.warn(`Hunter.io lookup failed: ${hunterError.message}`);
          // Continue with AI contacts even if Hunter.io fails
        }
      } else if (!this.hunterApiKey) {
        logger.warn('Hunter.io API key not configured, skipping email verification');
      } else {
        logger.warn('No domain found by AI research, skipping Hunter.io lookup');
      }

      // Validate and deduplicate contacts
      const enrichedContacts = this.validateAndDeduplicateContacts(allContacts);

      logger.info(
        `✓ Enriched ${development.projectName} with ${enrichedContacts.length} contact(s)`
      );

      return {
        ...development,
        contacts: enrichedContacts,
        developer: aiResearch.companyName || development.developer,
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

  private async hunterLookup(
    domain: string,
    keyPeople: Array<{ firstName: string; lastName: string; role?: string; linkedInUrl?: string }>
  ): Promise<ContactInfo[]> {
    const contacts: ContactInfo[] = [];

    // First: Domain Search - Get all emails at the company
    try {
      const domainSearchUrl = `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&api_key=${this.hunterApiKey}&limit=10`;

      logger.debug(`Calling Hunter.io Domain Search: ${domain}`);
      const response = await fetch(domainSearchUrl);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Hunter.io API error: ${response.status} - ${errorText}`);
      }

      const result: HunterDomainSearchResult = await response.json();

      if (result.data?.emails && result.data.emails.length > 0) {
        logger.info(`Found ${result.data.emails.length} email(s) via Domain Search`);

        for (const email of result.data.emails) {
          // Add email contact
          contacts.push({
            name: email.first_name && email.last_name
              ? `${email.first_name} ${email.last_name}`
              : undefined,
            role: email.position,
            type: 'Email',
            value: email.value,
            certainty: this.hunterScoreToCertainty(email.confidence),
            source: email.sources?.[0]?.uri || `Hunter.io - ${domain}`,
          });

          // Add LinkedIn if available
          if (email.linkedin) {
            contacts.push({
              name: email.first_name && email.last_name
                ? `${email.first_name} ${email.last_name}`
                : undefined,
              role: email.position,
              type: 'LinkedIn',
              value: email.linkedin,
              certainty: 'high',
              source: 'Hunter.io',
            });
          }
        }
      }
    } catch (error: any) {
      logger.error('Hunter.io Domain Search failed:', error.message);
      // Continue to Email Finder even if Domain Search fails
    }

    // Second: Email Finder - Find specific people's emails
    if (keyPeople && keyPeople.length > 0) {
      logger.info(`Looking up ${keyPeople.length} specific people via Email Finder`);

      for (const person of keyPeople) {
        try {
          // Rate limiting: small delay between requests
          await this.delay(500);

          const emailFinderUrl = `https://api.hunter.io/v2/email-finder?domain=${encodeURIComponent(domain)}&first_name=${encodeURIComponent(person.firstName)}&last_name=${encodeURIComponent(person.lastName)}&api_key=${this.hunterApiKey}`;

          logger.debug(`Finding email for: ${person.firstName} ${person.lastName}`);
          const response = await fetch(emailFinderUrl);

          if (!response.ok) {
            const errorText = await response.text();
            logger.warn(`Email Finder failed for ${person.firstName} ${person.lastName}: ${response.status} - ${errorText}`);
            continue;
          }

          const result: HunterEmailFinderResult = await response.json();

          logger.debug(`Hunter.io Email Finder response for ${person.firstName} ${person.lastName}:`, {
            email: result.data?.email || 'none',
            score: result.data?.score,
            firstName: result.data?.first_name,
            lastName: result.data?.last_name,
          });

          if (result.data?.email) {
            logger.info(`✓ Found email for ${person.firstName} ${person.lastName}: ${result.data.email}`);

            contacts.push({
              name: `${result.data.first_name} ${result.data.last_name}`,
              role: person.role || result.data.position,
              type: 'Email',
              value: result.data.email,
              certainty: this.hunterScoreToCertainty(result.data.score),
              source: result.data.sources?.[0]?.uri || 'Hunter.io',
            });

            // Add LinkedIn if available
            if (result.data.linkedin) {
              contacts.push({
                name: `${result.data.first_name} ${result.data.last_name}`,
                role: person.role || result.data.position,
                type: 'LinkedIn',
                value: result.data.linkedin,
                certainty: 'high',
                source: 'Hunter.io',
              });
            }
          }
        } catch (error: any) {
          logger.warn(`Email Finder error for ${person.firstName} ${person.lastName}:`, error.message);
          // Continue with next person
        }
      }
    }

    return contacts;
  }

  private hunterScoreToCertainty(score: number): 'low' | 'medium' | 'high' {
    // Hunter.io scores are 0-100
    if (score >= 80) return 'high';
    if (score >= 50) return 'medium';
    return 'low';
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

  private validateAndDeduplicateContacts(contacts: ContactInfo[]): ContactInfo[] {
    // Strict whitelist of allowed contact types
    const VALID_TYPES = ['Email', 'Phone', 'LinkedIn', 'Website', 'WhatsApp', 'Contact Form', 'Social Media'];

    // First validate
    const validContacts = contacts.filter((contact) => {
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
      const placeholders = ['not specified', 'unknown', 'n/a', 'not available', 'none', 'tbd', 'null'];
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
          // Add protocol if missing
          if (!contact.value.startsWith('http')) {
            if (contact.value.includes('.')) {
              contact.value = `https://${contact.value}`;
              logger.debug(`Added https:// protocol to website: ${contact.value}`);
            } else {
              logger.warn('Rejected invalid website:', contact.value);
              return false;
            }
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
    });

    // Then deduplicate by value (keep highest certainty)
    const deduped = new Map<string, ContactInfo>();

    for (const contact of validContacts) {
      const key = `${contact.type}:${contact.value.toLowerCase()}`;
      const existing = deduped.get(key);

      if (!existing) {
        deduped.set(key, contact);
      } else {
        // Keep the one with higher certainty
        const certaintyRank = { low: 1, medium: 2, high: 3 };
        if (certaintyRank[contact.certainty] > certaintyRank[existing.certainty]) {
          deduped.set(key, contact);
        }
      }
    }

    return Array.from(deduped.values()).map((contact) => ({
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
