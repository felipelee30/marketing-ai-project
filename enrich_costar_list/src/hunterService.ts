import axios from 'axios';
import { ContactInfo, HunterDomainResponse, HunterEmailResponse } from './types.js';

const HUNTER_API_BASE = 'https://api.hunter.io/v2';

/**
 * Result with credit tracking
 */
export interface HunterResult<T> {
  data: T;
  creditsUsed: number;
}

/**
 * Finds the domain for a company using Hunter.io Domain Search
 * @param companyName - Name of the company
 * @param apiKey - Hunter.io API key
 * @returns Company domain or null if not found
 */
export async function findCompanyDomain(
  companyName: string,
  apiKey: string
): Promise<string | null> {
  try {
    console.log(`      Searching for domain of ${companyName}...`);

    const response = await axios.get<HunterDomainResponse>(
      `${HUNTER_API_BASE}/domain-search`,
      {
        params: {
          company: companyName,
          api_key: apiKey,
          limit: 1
        }
      }
    );

    const domain = response.data.data?.domain;

    if (domain) {
      console.log(`      Found domain: ${domain}`);
      return domain;
    } else {
      console.log(`      No domain found for ${companyName}`);
      return null;
    }

  } catch (error: any) {
    if (error.response?.status === 429) {
      console.error(`      Hunter.io rate limit exceeded`);
    } else if (error.response?.status === 401) {
      console.error(`      Hunter.io authentication failed - check API key`);
    } else {
      console.error(`      Error finding domain:`, error.message);
    }
    return null;
  }
}

/**
 * Finds contact information for a person at a company using Hunter.io Email Finder
 * @param fullName - Person's full name
 * @param companyDomain - Company's domain
 * @param apiKey - Hunter.io API key
 * @returns Contact information or null if not found
 */
export async function findContactInfo(
  fullName: string,
  companyDomain: string,
  apiKey: string
): Promise<ContactInfo | null> {
  try {
    // Split name into first and last
    const nameParts = fullName.trim().split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(' ');

    console.log(`      Finding email for ${firstName} ${lastName} at ${companyDomain}...`);

    const response = await axios.get<HunterEmailResponse>(
      `${HUNTER_API_BASE}/email-finder`,
      {
        params: {
          domain: companyDomain,
          first_name: firstName,
          last_name: lastName,
          api_key: apiKey
        }
      }
    );

    const data = response.data.data;

    if (data && data.email) {
      console.log(`      Found email: ${data.email} (confidence: ${data.score}%)`);

      return {
        email: data.email,
        phone: data.phone_number || null,
        linkedinUrl: data.linkedin || null,
        confidence: data.score || null
      };
    } else {
      console.log(`      No email found for ${fullName}`);
      return null;
    }

  } catch (error: any) {
    if (error.response?.status === 429) {
      console.error(`      Hunter.io rate limit exceeded`);
    } else if (error.response?.status === 401) {
      console.error(`      Hunter.io authentication failed - check API key`);
    } else {
      console.error(`      Error finding contact:`, error.message);
    }
    return null;
  }
}

/**
 * Gets contact information for a person at a company (combines domain search + email finder)
 * @param fullName - Person's full name
 * @param companyName - Company name
 * @param apiKey - Hunter.io API key
 * @returns Contact information with credit usage
 */
export async function getContactInfo(
  fullName: string,
  companyName: string,
  apiKey: string
): Promise<HunterResult<ContactInfo | null>> {
  let creditsUsed = 0;

  // First, find the company's domain (1 credit)
  const domain = await findCompanyDomain(companyName, apiKey);
  creditsUsed += 1;  // Domain Search always costs 1 credit

  if (!domain) {
    console.log(`      Cannot find contact info without company domain`);
    return { data: null, creditsUsed };
  }

  // Then, find the person's contact information (1 credit)
  const contactInfo = await findContactInfo(fullName, domain, apiKey);
  creditsUsed += 1;  // Email Finder costs 1 credit

  return { data: contactInfo, creditsUsed };
}

/**
 * Delays execution for a specified time (useful for rate limiting)
 * @param ms - Milliseconds to delay
 */
export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Checks Hunter.io API quota status
 * @param apiKey - Hunter.io API key
 * @returns Quota information
 */
export async function checkApiQuota(apiKey: string): Promise<{
  requests: number;
  limit: number;
  remaining: number;
} | null> {
  try {
    const response = await axios.get(
      `${HUNTER_API_BASE}/account`,
      {
        params: {
          api_key: apiKey
        }
      }
    );

    const data = response.data.data;

    return {
      requests: data.requests,
      limit: data.requests_limit,
      remaining: data.requests_limit - data.requests
    };

  } catch (error) {
    console.error('Error checking API quota:', error);
    return null;
  }
}

/**
 * Enriches an email address with Hunter.io to get additional contact info
 * @param email - Email address to enrich
 * @param apiKey - Hunter.io API key
 * @returns Additional contact information with credit usage (1 credit)
 */
export async function enrichEmailWithHunter(
  email: string,
  apiKey: string
): Promise<HunterResult<{ phone: string | null; linkedinUrl: string | null } | null>> {
  try {
    console.log(`      Enriching email ${email} with Hunter.io...`);

    const response = await axios.get(
      `${HUNTER_API_BASE}/people/find`,
      {
        params: {
          email: email,
          api_key: apiKey
        }
      }
    );

    const data = response.data.data;

    if (data) {
      const phone = data.phone_number || null;
      const linkedin = data.linkedin_url || null;

      if (phone || linkedin) {
        console.log(`      Enrichment found: ${phone ? 'phone' : ''}${phone && linkedin ? ', ' : ''}${linkedin ? 'LinkedIn' : ''}`);
      } else {
        console.log(`      No additional info found in enrichment`);
      }

      return {
        data: {
          phone: phone,
          linkedinUrl: linkedin
        },
        creditsUsed: 1  // Email Enrichment costs 1 credit
      };
    }

    return { data: null, creditsUsed: 1 };  // Still charged even if no data found

  } catch (error: any) {
    if (error.response?.status === 429) {
      console.error(`      Hunter.io rate limit exceeded`);
    } else if (error.response?.status === 401) {
      console.error(`      Hunter.io authentication failed`);
    } else {
      console.error(`      Error enriching email:`, error.message);
    }
    return { data: null, creditsUsed: 0 };  // No charge on error
  }
}

/**
 * Verifies an email address using Hunter.io Email Verifier
 * @param email - Email address to verify
 * @param apiKey - Hunter.io API key
 * @returns Verification result with credit usage (0.5 credits)
 */
export async function verifyEmail(
  email: string,
  apiKey: string
): Promise<HunterResult<{ valid: boolean; score: number; status: string } | null>> {
  try {
    console.log(`      Verifying email ${email}...`);

    const response = await axios.get(
      `${HUNTER_API_BASE}/email-verifier`,
      {
        params: {
          email: email,
          api_key: apiKey
        }
      }
    );

    const data = response.data.data;

    if (data) {
      const valid = data.status === 'valid' || data.status === 'accept_all';
      console.log(`      Verification: ${data.status} (score: ${data.score})`);

      return {
        data: {
          valid: valid,
          score: data.score || 0,
          status: data.status
        },
        creditsUsed: 0.5  // Email Verifier costs 0.5 credits
      };
    }

    return { data: null, creditsUsed: 0.5 };  // Still charged even if no data

  } catch (error: any) {
    if (error.response?.status === 429) {
      console.error(`      Hunter.io rate limit exceeded`);
    } else if (error.response?.status === 401) {
      console.error(`      Hunter.io authentication failed`);
    } else {
      console.error(`      Error verifying email:`, error.message);
    }
    return { data: null, creditsUsed: 0 };  // No charge on error
  }
}
