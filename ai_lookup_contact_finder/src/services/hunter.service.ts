import { config } from "../config";
import { logger } from "../utils/logger";

export interface DomainSearchParams {
  domain?: string;
  company?: string;
  job_titles?: string;
}

export interface DomainSearchResponse {
  data: {
    domain: string;
    disposable: boolean;
    webmail: boolean;
    accept_all: boolean;
    pattern: string;
    organization: string;
    emails: Array<{
      value: string;
      type: string;
      confidence: number;
      first_name: string;
      last_name: string;
      position: string;
      seniority: string;
      department: string;
      linkedin: string;
      twitter: string;
      phone_number: string;
      verification: {
        date: string;
        status: string;
      };
    }>;
  };
  meta: {
    results: number;
    limit: number;
    offset: number;
    params: {
      domain?: string;
      company?: string;
      type?: string;
    };
  };
}

/**
 * Service for interacting with Hunter.io API
 */
export class HunterService {
  private readonly baseUrl = "https://api.hunter.io/v2";

  /**
   * Search for email addresses associated with a domain or company
   * @param params - Search parameters (must include either domain or company)
   * @returns Domain search results
   * @throws Error if neither domain nor company is provided
   */
  async domainSearch(
    params: DomainSearchParams,
  ): Promise<DomainSearchResponse> {
    if (!params.domain && !params.company) {
      throw new Error(
        "Either 'domain' or 'company' parameter is required for domain search",
      );
    }

    const queryParams = new URLSearchParams({
      api_key: config.hunterApiKey,
    });

    if (params.domain) {
      queryParams.append("domain", params.domain);
    }

    if (params.company) {
      queryParams.append("company", params.company);
    }

    if (params.job_titles) {
      queryParams.append("job_titles", params.job_titles);
    }

    const url = `${this.baseUrl}/domain-search?${queryParams.toString()}`;

    logger.debug(
      `Making request to Hunter.io: ${url.replace(config.hunterApiKey, "***")}`,
    );

    try {
      const response = await fetch(url);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          `Hunter.io API error (${response.status}): ${JSON.stringify(errorData)}`,
        );
      }

      const data = (await response.json()) as DomainSearchResponse;
      logger.debug(
        `Hunter.io response: ${data.meta?.results || 0} results found`,
      );

      return data;
    } catch (error) {
      logger.error("Error calling Hunter.io API:", error);
      throw error;
    }
  }
}
