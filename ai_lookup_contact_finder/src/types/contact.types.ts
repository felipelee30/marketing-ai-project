export interface Contact {
  value: string;
  type: string | null;
  confidence: number | null;
  first_name: string | null;
  last_name: string | null;
  position: string | null;
  seniority: string | null;
  department: string | null;
  linkedin: string | null;
  twitter: string | null;
  phone_number: string | null;
  verification: {
    date: string;
    status: string;
  } | null;
}

export interface CompanyResult {
  companyName: string;
  contacts: Contact[];
  source: "hunter_company" | "hunter_domain" | "claude_direct";
}

export interface RowResult {
  row: number;
  propertyName: string;
  location: string;
  owner: CompanyResult | null;
  developer: CompanyResult | null;
}
