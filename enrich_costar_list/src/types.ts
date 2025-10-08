/**
 * Property data from CoStar XLSX file
 */
export interface PropertyData {
  // Address & Location
  'Property Address': string;
  'Property Name': string;
  'City': string;
  'State': string;
  'Zip': string;
  'County Name': string;
  'Market Name': string;
  'Submarket Name': string;

  // Building Details
  'Building Status': string;
  'Year Built': number;
  'Class': string;
  'Units': number;
  'Style': string;
  'RBA': number;
  'Secondary Type': string;
  'Year Renovated': number;
  'Number Of Stories': number;

  // Companies & Contacts (Priority for selection)
  'Developer Name': string;
  'Owner Name': string;
  'Owner Contact': string;
  'Property Manager Name': string;
  'Property Manager Phone': string;
  'Property Manager Contact': string;

  // Ratings & Certifications
  'Star Rating': number;
  'Energy Star': string;
  'LEED Certified': string;

  // Financial Data
  'For Sale Price': string;
  'For Sale Status': string;
  '$Price/Unit': string;
  'Cap Rate': string;
  'Vacancy %': string;

  // Unit & Rent Details
  'Avg Unit SF': number;
  'Avg Asking/Unit': string;
  'Avg Asking/SF': string;
  'Avg Effective/Unit': string;
  'Avg Effective/SF': string;
  'Avg Concessions %': string;
  '% Studios': string;
  '% 1-Bed': string;
  '% 2-Bed': string;
  '% 3-Bed': string;
  '% 4-Bed': string;
  'Rent Type': string;
  'Affordable Type': string;
  'Market Segment': string;

  // Parking & Other Details
  'Parking Spaces/Unit': string;
  'Number Of Parking Spaces': number;
  'Days On Market': number;

  // FEMA & Flood Data
  'FEMA Map Date': string;
  'FEMA Map Identifier': string;
  'FIRM ID': string;
  'FIRM Panel Number': string;
  'In SFHA': string;
  'Floodplain Area': string;

  // Additional Fields
  'Construction Begin': string;
  'Fund Name': string;
  'Property Type': string;
  'Sales Contact': string;
  'Sales Contact Phone': string;
  'Subcontinent': string;
  'Total Buildings': number;
  'Zoning': string;
  'PropertyID': string;
  'Amenities': string;
  'Features': string;

  // Allow for any additional columns
  [key: string]: any;
}

/**
 * Essential property information for output
 */
export interface PropertySummary {
  propertyAddress: string;
  propertyName: string;
  city: string;
  state: string;
  zip: string;
  buildingStatus: string;
  yearBuilt: number;
  class: string;
  units: number;
  ownerName: string;
  developerName: string;
  propertyManagerName: string;
}

/**
 * Contact information (person + enrichment data)
 */
export interface Contact {
  fullName: string;
  role: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  companyName: string;
  companySource: 'Owner' | 'Developer' | 'Property Manager' | 'Marketing (Inferred)';
}

/**
 * Enriched property with array of contacts
 */
export interface EnrichedProperty {
  property: PropertySummary;
  contacts: Contact[];
}

/**
 * @deprecated Use Contact interface instead
 * Enriched property data with contact information
 */
export interface EnrichedPropertyData extends PropertyData {
  'Contact Company Name': string;
  'Contact Full Name': string;
  'Contact Role': string;
  'Contact Email': string;
  'Contact Phone': string;
  'Contact LinkedIn URL': string;
}

/**
 * Company selection result
 */
export interface SelectedCompany {
  companyName: string;
  source: 'Owner' | 'Developer' | 'Property Manager' | 'Marketing (Inferred)';
}

/**
 * Person identified by AI (with optional contact info from web search)
 */
export interface PersonInfo {
  fullName: string;
  role: string;
  email?: string;         // Optional: Claude may find this during web search
  phone?: string;         // Optional: Claude may find this during web search
  linkedinUrl?: string;   // Optional: Claude may find this during web search
}

/**
 * Contact information from Hunter.io
 */
export interface ContactInfo {
  email: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  confidence: number | null;
}

/**
 * Hunter.io Domain Search Response
 */
export interface HunterDomainResponse {
  data: {
    domain: string;
    organization: string;
  } | null;
}

/**
 * Hunter.io Email Finder Response
 */
export interface HunterEmailResponse {
  data: {
    email: string | null;
    first_name: string;
    last_name: string;
    position: string | null;
    phone_number: string | null;
    linkedin: string | null;
    score: number;
  } | null;
}

/**
 * Configuration for the enrichment process
 */
export interface EnrichmentConfig {
  inputDir: string;
  outputDir: string;
  maxRows: number;
  rowOffset: number;                 // Number of rows to skip before reading
  anthropicApiKey: string;
  anthropicModel: string;
  hunterApiKey: string;
  enableEmailValidation: boolean;   // Verify Claude-found emails (0.5 credits/email)
  enableEmailEnrichment: boolean;    // Get LinkedIn/phone from Hunter (1 credit/email)
}
