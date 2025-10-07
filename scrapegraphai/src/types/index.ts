export interface ScraperConfig {
  provider?: 'anthropic' | 'openai';
  apiKey?: string;
  model?: string;
  verbose?: boolean;
  headless?: boolean;
  timeout?: number;
  maxRetries?: number;
  maxContentLength?: number;
  outputDir?: string;
  outputFormat?: 'json' | 'csv' | 'md';
  enableContactEnrichment?: boolean;
  webSearchMaxUses?: number;
  hunterApiKey?: string;
}

export interface NavigationTarget {
  url: string;
  searchQuery: string;
  maxDepth?: number;
  followPatterns?: string[];
}

export interface ContactInfo {
  name?: string;
  role?: string;
  type: 'Phone' | 'Email' | 'WhatsApp' | 'Website' | 'Contact Form' | 'LinkedIn' | 'Social Media';
  value: string;
  certainty: 'low' | 'medium' | 'high';
  source?: string;
}

export interface RealEstateDevelopment {
  projectName: string;
  developer?: string;
  status: 'Pre-Launch' | 'Under Construction' | 'Newly Completed' | 'Unknown';
  propertyTypes: Array<'Apartment' | 'Townhouse' | 'Commercial' | 'Other'>;
  location?: string;
  description?: string;
  contacts: ContactInfo[];
  sourceUrl?: string;
}

export interface NextAction {
  type: 'CRAWL_LIST' | 'EXTRACT' | 'STOP';
  urls: string[];
  summary: string;
}

export interface ScrapedData {
  url: string;
  title?: string;
  content: any;
  timestamp: Date;
  metadata?: Record<string, any>;
  developments?: RealEstateDevelopment[];
  nextAction?: NextAction;
}

export interface NavigationStep {
  action: 'click' | 'navigate' | 'scroll' | 'wait';
  selector?: string;
  url?: string;
  description: string;
}

export interface AIPrompt {
  task: string;
  context?: string;
  outputFormat?: 'json' | 'text' | 'structured';
}