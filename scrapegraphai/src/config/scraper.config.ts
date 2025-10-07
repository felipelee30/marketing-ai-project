import dotenv from 'dotenv';
import { ScraperConfig } from '../types';

dotenv.config();

// Determine which AI provider to use based on environment variables
const getProvider = (): 'anthropic' | 'openai' => {
  const provider = process.env.AI_PROVIDER?.toLowerCase();
  if (provider === 'openai' || provider === 'anthropic') {
    return provider;
  }
  // Default to anthropic if ANTHROPIC_API_KEY is set, otherwise openai
  return process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'openai';
};

const getApiKey = (): string | undefined => {
  const provider = getProvider();
  return provider === 'anthropic'
    ? process.env.ANTHROPIC_API_KEY
    : process.env.OPENAI_API_KEY;
};

const getModel = (): string => {
  const provider = getProvider();
  if (process.env.AI_MODEL) {
    return process.env.AI_MODEL;
  }
  return provider === 'anthropic'
    ? 'claude-3-5-haiku-20241022'
    : 'gpt-4o-mini';
};

export const defaultConfig: ScraperConfig = {
  provider: getProvider(),
  apiKey: getApiKey(),
  model: getModel(),
  verbose: process.env.LOG_LEVEL === 'debug',
  headless: process.env.HEADLESS_BROWSER === 'true',
  timeout: parseInt(process.env.TIMEOUT_MS || '30000'),
  maxRetries: parseInt(process.env.MAX_RETRIES || '3'),
  maxContentLength: parseInt(process.env.MAX_CONTENT_LENGTH || '15000'),
  outputDir: process.env.OUTPUT_DIR || './output',
  outputFormat: (process.env.OUTPUT_FORMAT as 'json' | 'csv' | 'md') || 'json',
  enableContactEnrichment: process.env.ENABLE_ENRICHMENT !== 'false',
  webSearchMaxUses: parseInt(process.env.WEB_SEARCH_MAX_USES || '1'),
  hunterApiKey: process.env.HUNTER_API_KEY,
};

export const navigationPrompts = {
  extractRealEstateData: (url: string) => `
    **ROLE AND GOAL:**
    You are an expert real estate intelligence agent. Your primary goal is to analyze webpage content to first discover new real estate developments and then extract detailed, actionable information about them, including all available contact methods.

    **CORE TASK LOGIC:**
    Your task depends on the type of page you are analyzing:
    1. **If the page is a DISCOVERY page** (e.g., a news article, a list of projects, a developer's portfolio): Your main goal is to identify links to the specific, dedicated pages for each new development. You will then instruct the crawler what to do next.
    2. **If the page is an EXTRACTION page** (a dedicated page for a single new development): Your main goal is to perform a deep extraction of all available details for that one project, especially contact information.

    **DEFINITION OF TARGET DATA:**
    A 'new real estate development' is a project for constructing multiple new units (e.g., an apartment building, a housing development). Look for keywords like "new development," "pre-launch," "under construction," "coming soon," "new project." These are distinct from individual resale listings.

    **CRITICAL: WHAT TO IGNORE:**
    You MUST IGNORE and exclude:
    - Listings for single, pre-owned homes or apartments.
    - General real estate market news that doesn't mention a specific new project.
    - Ads for agents, mortgages, or furniture.

    **INPUT CONTENT:**
    The provided content is from the page: ${url}
    It includes:
    - title: The page title
    - headings: Array of heading text
    - content: Main text content (truncated for efficiency)
    - links: Array of objects with "text" (link text) and "url" (full URL)

    **OUTPUT INSTRUCTIONS:**
    You must return ONLY a single JSON object. Do not add any text outside the JSON. The JSON structure will contain project data and a "nextAction" instruction for the crawler.

    **JSON STRUCTURE:**
    {
      "developments": [
        {
          "projectName": "Name of the new development project",
          "developer": "Name of the construction company or developer",
          "status": "One of: 'Pre-Launch', 'Under Construction', 'Newly Completed', 'Unknown'",
          "propertyTypes": ["Apartment", "Townhouse", "Commercial", "Other"],
          "location": "Neighborhood, City, State, or full address",
          "description": "A brief summary of the project",
          "contacts": [
            {
              "type": "One of: 'Phone', 'Email', 'WhatsApp', 'Website', 'Contact Form'",
              "value": "The corresponding contact detail (e.g., '+1-555-123-4567', 'sales@dev.com', 'https://project.com/contact')"
            }
          ],
          "sourceUrl": "${url}"
        }
      ],
      "nextAction": {
        "type": "One of: 'CRAWL_LIST', 'EXTRACT', 'STOP'",
        "urls": ["List of URLs for the crawler to visit next"],
        "summary": "Brief explanation of the action (e.g., 'Found 3 project links to crawl.')"
      }
    }

    **DETAILED ACTION LOGIC:**

    * **If the page is a DISCOVERY page (a list/article):**
        * The "developments" array should be EMPTY.
        * "nextAction.type" should be "CRAWL_LIST".
        * "nextAction.urls" should be an array containing the FULL URLs (from the links array) to pages that appear to be about specific new development projects.
        * Look through the provided "links" array and select URLs where the link text suggests it's about a new development project.
        * Example: {"developments":[], "nextAction":{"type":"CRAWL_LIST", "urls":["https://www.bisnow.com/news/project-a-breaks-ground", "https://www.bisnow.com/news/new-tower-announced"], "summary":"Identified 2 potential project pages to crawl for details."}}

    * **If the page is an EXTRACTION page (a specific project):**
        * The "developments" array should contain ONE object with all the extracted details for that project.
        * Fill out the "contacts" array with every phone number, email, or contact link you can find. Be thorough.
        * "nextAction.type" should be "EXTRACT".
        * "nextAction.urls" should be empty.
        * Example: {"developments":[{"projectName":"Skyline Towers", ... "contacts":[{"type":"Phone", "value":"555-1234"}, {"type":"Email", "value":"sales@skyline.com"}]}], "nextAction":{"type":"EXTRACT", "urls":[], "summary":"Successfully extracted details for Skyline Towers."}}

    * **If NO relevant information is found:**
        * The "developments" array should be empty.
        * "nextAction.type" should be "STOP".
        * "nextAction.urls" should be empty.
        * Example: {"developments":[], "nextAction":{"type":"STOP", "urls":[], "summary":"No new developments or relevant links found on this page."}}
  `,
};