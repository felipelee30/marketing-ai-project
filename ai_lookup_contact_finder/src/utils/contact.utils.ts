import { Contact } from "../types/contact.types";

export function extractDomain(email: string): string | null {
  const match = email.match(/@(.+)$/);
  return match ? match[1] : null;
}

export function convertToContact(email: string): Contact {
  return {
    value: email,
    type: null,
    confidence: null,
    first_name: null,
    last_name: null,
    position: null,
    seniority: null,
    department: null,
    linkedin: null,
    twitter: null,
    phone_number: null,
    verification: null,
  };
}

export function deduplicateContacts(contacts: Contact[]): Contact[] {
  const seen = new Set<string>();
  return contacts.filter((contact) => {
    if (seen.has(contact.value.toLowerCase())) {
      return false;
    }
    seen.add(contact.value.toLowerCase());
    return true;
  });
}

/**
 * Check if two company names should be treated as the same company
 * Returns true if they're identical or if one name contains the other
 */
export function areSameCompany(
  company1: string | undefined,
  company2: string | undefined,
): boolean {
  if (!company1 || !company2) return false;

  const name1 = company1.trim().toLowerCase();
  const name2 = company2.trim().toLowerCase();

  // Exact match
  if (name1 === name2) return true;

  // One contains the other
  if (name1.includes(name2) || name2.includes(name1)) return true;

  return false;
}

/**
 * Parse Claude's JSON response, extracting JSON from anywhere in the response
 * Handles cases where Claude adds explanatory text before/after the JSON
 */
export function parseClaudeJSON(response: string): any {
  const cleaned = response.trim();

  // Try to find JSON within markdown JSON code fences (```json ... ```)
  const jsonBlockMatch = cleaned.match(/```json\s*([\s\S]*?)```/);
  if (jsonBlockMatch) {
    return JSON.parse(jsonBlockMatch[1].trim());
  }

  // Try to find JSON within generic code fences (``` ... ```)
  const codeBlockMatch = cleaned.match(/```\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    return JSON.parse(codeBlockMatch[1].trim());
  }

  // Try to find raw JSON object (look for { ... })
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    return JSON.parse(jsonMatch[0]);
  }

  // Fallback: try to parse the entire response
  return JSON.parse(cleaned);
}
