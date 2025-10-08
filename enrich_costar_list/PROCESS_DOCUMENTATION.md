# CoStar Property Contact Enrichment - Process Documentation

## Table of Contents
1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Detailed Process Flow](#detailed-process-flow)
4. [Module Breakdown](#module-breakdown)
5. [API Integration Details](#api-integration-details)
6. [Credit Usage & Cost Analysis](#credit-usage--cost-analysis)
7. [Error Handling & Retry Logic](#error-handling--retry-logic)
8. [Configuration Options](#configuration-options)

---

## Overview

This script automates the process of enriching real estate property data with contact information for key decision-makers. It combines multiple data sources to find and validate contact details for marketing, sales, and property management professionals.

### High-Level Flow
```
XLSX Input → Read Properties (with offset) → Get Target Companies (Owner + Developer) →
Loop Through Companies → AI Web Search (5 searches/company) →
Hunter.io Enrichment → Validate/Enrich Emails → Aggregate Contacts → JSON Output
```

### Technologies Used
- **Node.js/TypeScript**: Runtime and language
- **Anthropic Claude AI**: Web search and contact discovery
- **Hunter.io API**: Email finding, validation, and enrichment
- **ExcelJS**: XLSX file reading
- **Axios**: HTTP requests

---

## Architecture

### File Structure
```
src/
├── index.ts                 # Main orchestration logic
├── types.ts                 # TypeScript interfaces
├── fileReader.ts            # XLSX reading
├── companySelector.ts       # Company priority logic
├── anthropicService.ts      # Claude AI integration
├── hunterService.ts         # Hunter.io API integration
└── fileWriter.ts            # JSON output writing
```

### Data Flow
```
PropertyData (XLSX)
    ↓
PropertySummary + SelectedCompany
    ↓
PersonInfo[] (from Claude)
    ↓
Contact[] (enriched with Hunter.io)
    ↓
EnrichedProperty (JSON output)
```

---

## Detailed Process Flow

### Step 1: Configuration & Initialization

**File**: `src/index.ts` (lines 36-67)

1. **Load Environment Variables**
   - Reads `.env` file for API keys and configuration
   - Validates required keys (ANTHROPIC_API_KEY, HUNTER_API_KEY)

2. **Configuration Object**
   ```typescript
   {
     inputDir: "input/",
     outputDir: "output/",
     maxRows: 5,                           // Limit for testing
     rowOffset: 0,                         // Skip first N rows (for pagination)
     anthropicApiKey: "sk-ant-...",
     anthropicModel: "claude-sonnet-4-20250514",
     hunterApiKey: "f2cc...",
     enableEmailValidation: false,         // 0.5 credits per email
     enableEmailEnrichment: false,         // 1 credit per email
   }
   ```

3. **Display Configuration**
   - Shows all settings to user
   - Important for understanding costs and behavior

---

### Step 2: Read Input File

**File**: `src/fileReader.ts`

#### 2.1 File Location
- Looks in `input/` directory
- Finds first `.xlsx` file
- Throws error if no file found

#### 2.2 XLSX Processing
```typescript
workbook.xlsx.readFile(filePath)
  ↓
worksheet.getRows()
  ↓
Parse headers (skip first empty column)
  ↓
Map rows to PropertyData objects
  ↓
Limit to maxRows
```

#### 2.3 Data Validation
- Checks for required columns
- Handles missing/null values
- Converts types (numbers, strings)

#### 2.4 Output
Returns array of `PropertyData` objects with 65+ fields including:
- Property Address, Name, City, State, Zip
- Owner Name, Developer Name, Property Manager Name
- Building details (Year Built, Class, Units)
- Financial data (Vacancy %, Cap Rate)

---

### Step 3: Process Each Property

**File**: `src/index.ts` (lines 79-256)

For each property, execute the following sub-steps:

---

#### 3.1 Create Property Summary

**File**: `src/index.ts` (lines 87-100)

Extract only essential fields from the 65+ column PropertyData:

```typescript
PropertySummary = {
  propertyAddress: string,
  propertyName: string,
  city: string,
  state: string,
  zip: string,
  buildingStatus: string,
  yearBuilt: number,
  class: string,
  units: number,
  ownerName: string,
  developerName: string,
  propertyManagerName: string
}
```

**Why?** Reduces output file size by only keeping relevant fields.

---

#### 3.2 Validate Property Data

**File**: `src/fileReader.ts` (lines 78-89)

Checks if property has at least one valid company:
- Owner Name
- Developer Name
- Property Manager Name

**If invalid**: Skip property, add to output with empty contacts array.

---

#### 3.3 Get Target Companies

**File**: `src/companySelector.ts`

**Function**: `getTargetCompanies()` - Returns array of companies to search

**Companies Collected** (not priority order - searches BOTH):
1. **Owner Name** - If valid
2. **Developer Name** - If valid

**Logic**:
```typescript
const companies = []

// Add Owner if valid
if (ownerName && isValidCompanyName(ownerName))
  companies.push({ companyName: ownerName, source: "Owner" })

// Add Developer if valid
if (developerName && isValidCompanyName(developerName))
  companies.push({ companyName: developerName, source: "Developer" })

return companies  // Returns 0-2 companies
```

**Company Name Validation**:
- Uses word boundary matching to avoid false positives
- Example: "3w management" is valid (doesn't match "na" pattern inside "management")
- Rejects: "N/A", "Unknown", "TBD", "None", "Not Available", etc.
- Minimum length: 2 characters

**Why search both?**
- Owners make final decisions and handle property marketing
- Developers handle new construction marketing and leasing
- Searching both maximizes contact discovery (~2x contacts per property)

---

#### 3.4 Process Each Company (Loop)

**File**: `src/index.ts` (lines 123-258)

**NEW**: The script now loops through EACH company returned by `getTargetCompanies()`:

```typescript
const targetCompanies = getTargetCompanies(property)  // Returns 0-2 companies

for (let companyIndex = 0; companyIndex < targetCompanies.length; companyIndex++) {
  const selectedCompany = targetCompanies[companyIndex]

  // Find key people for THIS company
  const people = await findKeyPeople(...)

  // Enrich contacts for THIS company
  for (const person of people) {
    // ... enrichment logic ...
    contacts.push(contact)  // All contacts go into same array
  }

  // Delay before next company (if not last)
  if (companyIndex < targetCompanies.length - 1) {
    await delay(10000)  // 10 seconds between companies
  }
}

// Final contacts array contains contacts from ALL companies
enrichedProperties.push({ property, contacts })
```

**Key Points**:
- If property has Owner + Developer: searches BOTH (2 AI calls, 2x credits)
- If property has only one: searches just that one (1 AI call)
- All contacts aggregated into single array per property
- Each contact's `companySource` field shows "Owner" or "Developer"
- 10-second delay between companies (within same property)
- 60-second delay between properties (for Anthropic rate limits)

---

#### 3.5 Find Key People with Claude AI

**File**: `src/anthropicService.ts` (lines 11-198)

This is the most complex step. Let's break it down:

##### 3.4.1 Retry Loop
```typescript
for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    // API call
  } catch (error) {
    // Rate limit handling
  }
}
```

**Handles**:
- Transient errors
- Rate limiting (429 errors)
- Network issues

##### 3.4.2 Construct AI Prompt

The prompt instructs Claude to:

1. **Search the web** for the company
2. **Find up to 5 senior decision-makers** in specific roles (priority order):
   - Head of Marketing
   - VP of Marketing
   - Marketing Manager
   - Marketing Director
   - Property Manager
   - Property Director
   - Business Director
   - Sales Director
   - Head of Sales
   - Head of Business Development
   - Designated Broker
   - Director of Development
   - Founder/CEO

3. **Search for contact info**:
   - Email addresses
   - **Phone numbers (MOBILE/CELL PREFERRED over office numbers)**
   - LinkedIn profile URLs

4. **Phone number requirements** (NEW):
   - PRIORITIZE mobile/cell phone numbers
   - Look for direct lines, personal numbers
   - AVOID main office switchboard or reception desk phones
   - Search LinkedIn "Contact Info", personal websites, business cards
   - If only office number available, include it (better than nothing)

5. **Return structured JSON**:
   ```json
   {
     "people": [
       {
         "fullName": "John Smith",
         "role": "VP of Marketing",
         "email": "jsmith@company.com or null",
         "phone": "+1-234-567-8900 or null",
         "linkedinUrl": "https://linkedin.com/in/jsmith or null"
       }
     ]
   }
   ```

##### 3.4.3 API Call Configuration

```typescript
anthropic.messages.create({
  model: "claude-sonnet-4-20250514",
  max_tokens: 4096,  // Increased for larger responses with more contacts
  messages: [{ role: "user", content: prompt }],
  tools: [
    {
      type: "web_search_20250305",
      name: "web_search",
      max_uses: 5  // Up to 5 web searches per company (increased from 3)
    }
  ]
})
```

**Token Usage**: ~7,000-12,000 input tokens per request (including web search results)

##### 3.4.4 Response Processing

1. **Extract Text Blocks**
   ```typescript
   for (const block of message.content) {
     if (block.type === "text") {
       responseText += block.text + "\n";
     }
   }
   ```

   Claude's response may include multiple blocks:
   - `tool_use` blocks (web searches)
   - `text` blocks (actual response)

2. **Parse JSON**
   - Remove markdown code blocks (```json ... ```)
   - Extract JSON with regex: `/{[\s\S]*}/`
   - Parse with `JSON.parse()`

3. **Validate & Clean**
   ```typescript
   validPeople = parsed.people
     .filter(person =>
       person.fullName &&
       person.role &&
       nameParts.length >= 2 &&  // First + Last name
       !invalidNames.includes(lowerName)  // No "John Doe" placeholders
     )
     .map(person => ({
       fullName: person.fullName,
       role: person.role,
       email: cleanOptional(person.email),      // null/"null"/"N/A" → undefined
       phone: cleanOptional(person.phone),
       linkedinUrl: cleanOptional(person.linkedinUrl)
     }))
   ```

4. **Debug Logging** (if DEBUG_MODE=true)
   ```
   [1] Joe Ferguson (Co-Founder & Managing Partner)
       LinkedIn: https://linkedin.com/in/joeferguson-cre ✓
   [2] Cait Carew (Principal)
       No contact info found by Claude
   ```

##### 3.4.5 Rate Limit Error Handling

If rate limit hit (429 error):

1. **Detect Error**
   ```typescript
   const isRateLimitError =
     error.status === 429 ||
     error.error?.error?.type === 'rate_limit_error'
   ```

2. **Extract Wait Time**
   - Check `retry-after` header (seconds to wait)
   - Or check `anthropic-ratelimit-input-tokens-reset` (RFC3339 timestamp)
   - Default to 60 seconds if not available
   - Add 5 second buffer

3. **Wait & Retry**
   ```typescript
   console.log(`⏳ Waiting ${waitSeconds} seconds...`)
   await new Promise(resolve => setTimeout(resolve, waitSeconds * 1000))
   continue  // Retry the loop
   ```

4. **Max Retries**
   - Up to 3 attempts total
   - If all fail, return empty array `[]`

**Output**: Array of `PersonInfo` objects

---

#### 3.5 Enrich Each Person with Hunter.io

**File**: `src/index.ts` (lines 138-239)

For each person found by Claude, execute a **hybrid enrichment flow**:

##### 3.5.1 Initialize Contact Data

```typescript
let email = person.email || ""           // From Claude
let phone = person.phone || ""           // From Claude
let linkedinUrl = person.linkedinUrl || "" // From Claude
let contactCredits = 0
```

##### 3.5.2 Step A: Validate Claude-Found Email (Optional)

**Enabled if**: `ENABLE_EMAIL_VALIDATION=true`

**File**: `src/hunterService.ts` - `verifyEmail()` (lines 256-301)

```typescript
if (email && config.enableEmailValidation) {
  const validationResult = await verifyEmail(email, apiKey)
  contactCredits += validationResult.creditsUsed  // +0.5 credits

  if (!validationResult.data.valid) {
    console.log("⚠ Claude-found email invalid, using Hunter.io Email Finder...")
    email = ""  // Clear invalid email
  }
}
```

**API Call**:
```
GET https://api.hunter.io/v2/email-verifier
  ?email=john@company.com
  &api_key=...
```

**Response**:
```json
{
  "data": {
    "status": "valid",        // valid, invalid, accept_all, unknown
    "score": 100,             // 0-100 confidence
    "result": "deliverable",
    "email": "john@company.com"
  }
}
```

**Credit Cost**: 0.5 credits

**Valid Statuses**: `valid` or `accept_all`

---

##### 3.5.3 Step B: Find Email with Hunter.io (If Needed)

**Triggered if**: No valid email from Claude (or validation failed)

**File**: `src/hunterService.ts` - `getContactInfo()` (lines 127-148)

This function performs TWO Hunter.io API calls:

###### B.1: Domain Search

**Purpose**: Find company's email domain

```
GET https://api.hunter.io/v2/domain-search
  ?company=Block Real Estate Services LLC
  &api_key=...
  &limit=1
```

**Response**:
```json
{
  "data": {
    "domain": "blockllc.com",
    "organization": "Block Real Estate Services"
  }
}
```

**Credit Cost**: 1 credit

###### B.2: Email Finder

**Purpose**: Find person's email at that domain

```typescript
// Split name
const firstName = "Joe"
const lastName = "Ferguson"

GET https://api.hunter.io/v2/email-finder
  ?domain=blockllc.com
  &first_name=Joe
  &last_name=Ferguson
  &api_key=...
```

**Response**:
```json
{
  "data": {
    "email": "joe@blockllc.com",
    "first_name": "Joe",
    "last_name": "Ferguson",
    "score": 95,                    // Confidence 0-100
    "position": "Managing Partner",
    "phone_number": "+1-816-123-4567",
    "linkedin": "https://linkedin.com/in/joe-ferguson"
  }
}
```

**Credit Cost**: 1 credit

**Total for Email Finder**: 2 credits (Domain Search + Email Finder)

**Bonus**: Also extracts phone and LinkedIn if available

---

##### 3.5.4 Step C: Enrich Email (Optional)

**Enabled if**: `ENABLE_EMAIL_ENRICHMENT=true` AND we have an email

**File**: `src/hunterService.ts` - `enrichEmailWithHunter()` (lines 198-248)

**Purpose**: Get additional contact info (phone, LinkedIn) for a known email

```
GET https://api.hunter.io/v2/people/find
  ?email=joe@blockllc.com
  &api_key=...
```

**Response**:
```json
{
  "data": {
    "email": "joe@blockllc.com",
    "first_name": "Joe",
    "last_name": "Ferguson",
    "phone_number": "+1-816-123-4567",
    "linkedin_url": "https://linkedin.com/in/joe-ferguson",
    "twitter": "...",
    "company": "Block LLC"
  }
}
```

**Credit Cost**: 1 credit

**Preference**: Enrichment data overwrites Claude data (Hunter.io is more reliable)

```typescript
if (enrichmentResult.data) {
  phone = enrichmentResult.data.phone || phone        // Prefer Hunter
  linkedinUrl = enrichmentResult.data.linkedinUrl || linkedinUrl
}
```

---

##### 3.5.5 Create Contact Object

```typescript
const contact: Contact = {
  fullName: "Joe Ferguson",
  role: "Co-Founder & Managing Partner",
  email: "joe@lakeunionpartners.com",
  phone: "+1-206-123-4567",
  linkedinUrl: "https://linkedin.com/in/joeferguson-cre",
  companyName: "Lake Union Partners",
  companySource: "Owner"  // or "Developer" | "Property Manager" | "Marketing (Inferred)"
}
```

**Add to contacts array**

---

##### 3.5.6 Credit Tracking & Logging

```typescript
propertyCredits += contactCredits

// Debug logging
if (debugMode) {
  console.log(`      [Validation] Credits: 0.5`)
  console.log(`      [Email Finder] Credits: 2`)
  console.log(`      [Enrichment] Credits: 1`)
  console.log(`      [Contact Total] Credits: 3.5`)
}

// User-friendly logging
const sources = []
if (email) sources.push('email')
if (phone) sources.push('phone')
if (linkedinUrl) sources.push('LinkedIn')

if (sources.length > 0) {
  console.log(`    ✓ Joe Ferguson - email, phone, LinkedIn`)
} else {
  console.log(`    ○ Joe Ferguson - no contact info found`)
}
```

---

##### 3.5.7 Rate Limit Protection

```typescript
await delay(1000)  // 1 second between Hunter.io calls
```

**Why?** Hunter.io has rate limits. Small delay prevents hitting them.

---

#### 3.6 Property Summary

After processing all contacts for a property:

```typescript
console.log(`  Total contacts added: 3`)
console.log(`  Credits used for this property: 3.5`)
totalCreditsUsed += 3.5
console.log(`  Running total credits: 12.0`)
```

---

#### 3.7 Inter-Property Delay

```typescript
if (i < properties.length - 1) {
  console.log(`  ⏳ Waiting 60 seconds before next property...`)
  await delay(60000)
}
```

**Why 60 seconds?**
- Anthropic rate limit: 30,000 input tokens per minute
- Each property uses ~7,000-10,000 tokens with web search
- 60 seconds ensures we stay under the limit

---

### Step 4: Write Output File

**File**: `src/fileWriter.ts` (lines 33-51)

#### 4.1 Generate Filename

```typescript
const timestamp = new Date().toISOString()
  .replace(/T/, '_')
  .replace(/:/g, '-')
  .split('.')[0]

const filename = `enriched_properties_2025-10-07_18-17-28.json`
```

#### 4.2 Create Output Directory

```typescript
await fs.mkdir(outputDir, { recursive: true })
```

Creates `output/` directory if it doesn't exist.

#### 4.3 Write JSON

```typescript
const jsonContent = JSON.stringify(enrichedProperties, null, 2)
await fs.writeFile(outputPath, jsonContent, 'utf-8')
```

**Format**: Pretty-printed JSON with 2-space indentation

#### 4.4 Output Structure

```json
[
  {
    "property": {
      "propertyAddress": "123 Main St",
      "propertyName": "Edgewood Estates",
      "city": "Denver",
      "state": "CO",
      "zip": "80202",
      "buildingStatus": "Existing",
      "yearBuilt": 2015,
      "class": "A",
      "units": 200,
      "ownerName": "Value Builders",
      "developerName": "",
      "propertyManagerName": ""
    },
    "contacts": [
      {
        "fullName": "Glen Anderson",
        "role": "President/Owner",
        "email": "",
        "phone": "",
        "linkedinUrl": "",
        "companyName": "Value Builders",
        "companySource": "Owner"
      },
      {
        "fullName": "Josh Anderson",
        "role": "VP-Sales & Marketing",
        "email": "josh@valuebuilders.com",
        "phone": "+1-303-555-1234",
        "linkedinUrl": "https://linkedin.com/in/josh-anderson",
        "companyName": "Value Builders",
        "companySource": "Owner"
      }
    ]
  }
]
```

---

### Step 5: Final Summary

```
=== Enrichment Complete ===
Total Properties: 5
Properties with Contacts: 4
Total Contacts Found: 10
Contacts with Email: 7

=== Credit Usage Summary ===
Total Hunter.io Credits Used: 14.0
Average Credits per Property: 2.8

Output file: output/enriched_properties_2025-10-07_18-17-28.json
```

---

## Module Breakdown

### types.ts

All TypeScript interfaces:

```typescript
// Input from XLSX (65+ fields)
interface PropertyData { ... }

// Output summary (12 essential fields)
interface PropertySummary { ... }

// Company selection result
interface SelectedCompany {
  companyName: string
  source: 'Owner' | 'Developer' | 'Property Manager' | 'Marketing (Inferred)'
}

// Person found by Claude
interface PersonInfo {
  fullName: string
  role: string
  email?: string        // Optional
  phone?: string
  linkedinUrl?: string
}

// Final contact after enrichment
interface Contact {
  fullName: string
  role: string
  email: string
  phone: string
  linkedinUrl: string
  companyName: string
  companySource: 'Owner' | 'Developer' | 'Property Manager' | 'Marketing (Inferred)'
}

// Final output structure
interface EnrichedProperty {
  property: PropertySummary
  contacts: Contact[]
}

// Hunter.io API responses
interface HunterDomainResponse { ... }
interface HunterEmailResponse { ... }
interface ContactInfo { ... }

// Configuration
interface EnrichmentConfig {
  inputDir: string
  outputDir: string
  maxRows: number
  rowOffset: number                  // Skip first N rows before reading
  anthropicApiKey: string
  anthropicModel: string
  hunterApiKey: string
  enableEmailValidation: boolean
  enableEmailEnrichment: boolean
}
```

---

### companySelector.ts

**Main Function**: `getTargetCompanies(property: PropertyData): SelectedCompany[]`

**Returns**: Array of companies to search (max 2: Owner + Developer)

**Collection Logic**:
1. Add Owner Name (if valid)
2. Add Developer Name (if valid)

**Validation Function**: `isValidCompanyName(name: string): boolean`
- Uses word boundary regex matching (e.g., `/\bna\b/` not `/na/`)
- Prevents false positives like "management" matching "na" pattern
- Rejects: "N/A", "Unknown", "TBD", "None", "Not Available", "Not Disclosed", "Confidential", "Private"
- Minimum length: 2 characters
- Not empty/null

**Legacy Function**: `selectTargetCompany()` - Still available for backward compatibility but not used in main flow

**Company Name Validation Details**:

The validation uses word boundary regex matching to avoid false positives:

```typescript
// Example: Checking if "3w management" contains "na"
const escapedPattern = "na".replace(/[.*+?^${}()|[\]\\]/g, '\\$&')  // Escape regex chars
const regex = new RegExp(`\\b${escapedPattern}\\b`, 'i')             // Word boundaries
regex.test("3w management")  // false (na is inside "management", not a word)
regex.test("NA Properties")   // true (NA is a standalone word)
```

**Why this matters**:
- Before: "3w management" was rejected (substring "na" matched inside "ma**na**gement")
- After: "3w management" is accepted (word boundary prevents false match)
- Still rejects: "N/A", "NA Properties", "none", "unknown", etc.

---

### fileReader.ts

**Functions**:

1. **`readXLSXFile(inputDir, maxRows, offset)`**
   - Finds first .xlsx file in directory
   - Reads with ExcelJS
   - Skips first empty column
   - Parses headers
   - **Skips first `offset` data rows (for pagination)**
   - Maps rows to PropertyData objects
   - Limits to maxRows after offset
   - **Example**: `maxRows=10, offset=5` reads rows 7-16 (skips first 5, then reads 10)

2. **`validatePropertyData(property)`**
   - Checks for at least one valid company name
   - Returns boolean

---

### anthropicService.ts

**Functions**:

1. **`findKeyPeople(companyName, apiKey, model)`**
   - Retry loop (3 attempts)
   - Constructs AI prompt
   - Calls Anthropic API with web search
   - Parses JSON response
   - Validates person data
   - Handles rate limits
   - Returns PersonInfo[]

2. **`parseAIResponse(responseText)`**
   - Extracts JSON from markdown
   - Parses JSON
   - Validates structure
   - Cleans optional fields
   - Returns { people: PersonInfo[] }

3. **`extractJSON(text)`**
   - Removes ```json and ``` markers
   - Returns cleaned string

4. **`validatePersonInfo(person)`**
   - Checks full name (2+ parts)
   - Validates role exists
   - Rejects placeholder names
   - Returns boolean

---

### hunterService.ts

**Functions**:

1. **`findCompanyDomain(companyName, apiKey)`**
   - Calls Hunter.io Domain Search
   - Returns domain string or null
   - Cost: 1 credit

2. **`findContactInfo(fullName, domain, apiKey)`**
   - Splits name into first/last
   - Calls Hunter.io Email Finder
   - Returns ContactInfo or null
   - Cost: 1 credit

3. **`getContactInfo(fullName, companyName, apiKey)`**
   - Combines Domain Search + Email Finder
   - Returns HunterResult<ContactInfo | null>
   - Cost: 2 credits
   - Tracks credits used

4. **`enrichEmailWithHunter(email, apiKey)`**
   - Calls Hunter.io People Find
   - Gets phone/LinkedIn for email
   - Returns HunterResult<{ phone, linkedinUrl }>
   - Cost: 1 credit

5. **`verifyEmail(email, apiKey)`**
   - Calls Hunter.io Email Verifier
   - Checks if email is valid
   - Returns HunterResult<{ valid, score, status }>
   - Cost: 0.5 credits

6. **`delay(ms)`**
   - Simple setTimeout promise wrapper
   - Used for rate limiting

7. **`checkApiQuota(apiKey)`**
   - Calls Hunter.io Account endpoint
   - Returns quota info
   - Not used in current version

**HunterResult Interface**:
```typescript
interface HunterResult<T> {
  data: T
  creditsUsed: number
}
```

All Hunter.io functions return this to track credits.

---

### fileWriter.ts

**Functions**:

1. **`generateTimestampedFilename(prefix, extension)`**
   - Creates filename with ISO timestamp
   - Format: `prefix_YYYY-MM-DD_HH-MM-SS.extension`

2. **`writeEnrichedJSON(properties, outputDir, filename)`**
   - Creates output directory
   - Stringifies JSON with pretty-print
   - Writes to file
   - Returns output path

---

## API Integration Details

### Anthropic Claude API

**Endpoint**: `https://api.anthropic.com/v1/messages`

**Authentication**: `x-api-key: sk-ant-api03-...`

**Request**:
```typescript
{
  model: "claude-sonnet-4-20250514",
  max_tokens: 4096,  // Increased for more contacts
  messages: [
    { role: "user", content: "..." }
  ],
  tools: [
    {
      type: "web_search_20250305",
      name: "web_search",
      max_uses: 5  // Increased from 3
    }
  ]
}
```

**Response**:
```json
{
  "id": "msg_...",
  "type": "message",
  "role": "assistant",
  "content": [
    {
      "type": "tool_use",
      "id": "toolu_...",
      "name": "web_search",
      "input": { "query": "..." }
    },
    {
      "type": "text",
      "text": "{\"people\": [...]}"
    }
  ],
  "model": "claude-sonnet-4-20250514",
  "usage": {
    "input_tokens": 8234,
    "output_tokens": 412
  }
}
```

**Rate Limits**:
- 30,000 input tokens per minute
- Headers include current usage and reset time
- 429 error when exceeded

**Error Handling**:
- Retry on 429 with exponential backoff
- Extract wait time from headers
- Max 3 retries

---

### Hunter.io API

**Base URL**: `https://api.hunter.io/v2`

**Authentication**: Query parameter `api_key=...`

#### 1. Domain Search

**Endpoint**: `GET /domain-search`

**Parameters**:
- `company`: Company name
- `api_key`: API key
- `limit`: Number of results (we use 1)

**Response**:
```json
{
  "data": {
    "domain": "blockllc.com",
    "organization": "Block Real Estate Services",
    "emails": [...],
    "pattern": "{first}.{last}"
  },
  "meta": {
    "results": 25,
    "limit": 1
  }
}
```

**Cost**: 1 credit

---

#### 2. Email Finder

**Endpoint**: `GET /email-finder`

**Parameters**:
- `domain`: Company domain
- `first_name`: Person's first name
- `last_name`: Person's last name
- `api_key`: API key

**Response**:
```json
{
  "data": {
    "email": "john.smith@company.com",
    "first_name": "John",
    "last_name": "Smith",
    "score": 95,
    "position": "VP of Marketing",
    "phone_number": "+1-555-1234",
    "linkedin": "https://linkedin.com/in/johnsmith",
    "twitter": "@johnsmith",
    "sources": [...]
  },
  "meta": {
    "params": {...}
  }
}
```

**Cost**: 1 credit

---

#### 3. Email Verifier

**Endpoint**: `GET /email-verifier`

**Parameters**:
- `email`: Email to verify
- `api_key`: API key

**Response**:
```json
{
  "data": {
    "status": "valid",
    "result": "deliverable",
    "score": 100,
    "email": "john@company.com",
    "regexp": true,
    "gibberish": false,
    "disposable": false,
    "webmail": false,
    "mx_records": true,
    "smtp_server": true,
    "smtp_check": true,
    "accept_all": false,
    "block": false
  }
}
```

**Status Values**:
- `valid`: Email exists and is deliverable
- `invalid`: Email doesn't exist
- `accept_all`: Server accepts all emails
- `unknown`: Cannot determine
- `webmail`: Personal email (Gmail, etc.)

**Cost**: 0.5 credits

---

#### 4. People Find (Email Enrichment)

**Endpoint**: `GET /people/find`

**Parameters**:
- `email`: Email to enrich
- `api_key`: API key

**Response**:
```json
{
  "data": {
    "email": "john@company.com",
    "first_name": "John",
    "last_name": "Smith",
    "position": "VP of Marketing",
    "phone_number": "+1-555-1234",
    "linkedin_url": "https://linkedin.com/in/johnsmith",
    "twitter": "@johnsmith",
    "company": "Company Inc",
    "seniority": "executive",
    "department": "marketing"
  }
}
```

**Cost**: 1 credit

---

## Credit Usage & Cost Analysis

### Anthropic Costs

**Not tracked in script** (varies by prompt length and response)

Estimated per property:
- Input tokens: ~7,000-10,000 (includes web search results)
- Output tokens: ~300-500 (JSON response)

**Pricing** (as of 2025):
- Sonnet 4: $3 per million input tokens, $15 per million output tokens
- Per property: ~$0.03-$0.05

---

### Hunter.io Credit Scenarios

**IMPORTANT**: With the new multi-company search (Owner + Developer), expect roughly **2x the credits** per property compared to the old single-company approach.

#### Scenario 1: Both Features Disabled (Default)
```
ENABLE_EMAIL_VALIDATION=false
ENABLE_EMAIL_ENRICHMENT=false
```

**If Claude finds email**: 0 credits
**If Claude doesn't find email**: 2 credits (Domain Search + Email Finder)

**Average per contact**: ~1 credit
**Average per property** (with 2 companies, ~8 contacts): ~8 credits

---

#### Scenario 2: Validation Only
```
ENABLE_EMAIL_VALIDATION=true
ENABLE_EMAIL_ENRICHMENT=false
```

**If Claude finds valid email**: 0.5 credits (Validation)
**If Claude finds invalid email**: 2.5 credits (Validation + Domain Search + Email Finder)
**If Claude doesn't find email**: 2 credits (Domain Search + Email Finder)

**Average per contact**: ~1.5 credits
**Average per property** (with 2 companies, ~8 contacts): ~12 credits

---

#### Scenario 3: Enrichment Only
```
ENABLE_EMAIL_VALIDATION=false
ENABLE_EMAIL_ENRICHMENT=true
```

**If Claude finds email**: 1 credit (Enrichment)
**If Claude doesn't find email**: 3 credits (Domain Search + Email Finder + Enrichment)

**Average per contact**: ~2 credits
**Average per property** (with 2 companies, ~8 contacts): ~16 credits

---

#### Scenario 4: Both Enabled (Maximum Features)
```
ENABLE_EMAIL_VALIDATION=true
ENABLE_EMAIL_ENRICHMENT=true
```

**If Claude finds valid email**: 1.5 credits (Validation + Enrichment)
**If Claude finds invalid email**: 3.5 credits (Validation + Domain Search + Email Finder + Enrichment)
**If Claude doesn't find email**: 3 credits (Domain Search + Email Finder + Enrichment)

**Average per contact**: ~2.5 credits
**Average per property** (with 2 companies, ~8 contacts): ~20 credits

---

### Real-World Example (From OLD Single-Company Test Run)

**Configuration** (OLD - single company approach):
- MAX_ROWS=5
- Both features enabled
- Searching only ONE company per property

**Results**:
- Properties: 5
- Contacts found: 10
- Contacts with email: 7
- Total credits: 14.0
- Average per property: 2.8 credits
- Average per contact: 1.4 credits

**Breakdown**:
- Property 1 (3 contacts, no Claude emails): 6.0 credits
- Property 2 (3 contacts, all Claude emails): 1.5 credits (validation only, enrichment failed)
- Property 3 (3 contacts, 1 Claude email): 4.0 credits
- Property 4 (1 contact, Claude email): 0.5 credits
- Property 5 (0 contacts, rate limited): 0 credits

**NOTE**: With the NEW multi-company approach (Owner + Developer), expect roughly **2x these numbers** (5-6 credits per property on average, 16-20 contacts total for 5 properties).

---

## Error Handling & Retry Logic

### Anthropic Rate Limit Errors (429)

**Detection**:
```typescript
error.status === 429 ||
error.error?.error?.type === 'rate_limit_error'
```

**Response Headers**:
```
retry-after: 30
anthropic-ratelimit-input-tokens-limit: 30000
anthropic-ratelimit-input-tokens-remaining: 0
anthropic-ratelimit-input-tokens-reset: 2025-10-07T19:23:15Z
```

**Retry Logic**:
1. Parse `retry-after` header (seconds)
2. Or parse `anthropic-ratelimit-input-tokens-reset` (timestamp)
3. Calculate wait time
4. Add 5 second buffer
5. Log wait message
6. Sleep for wait time
7. Retry (up to 3 attempts total)

**Example**:
```
⚠ Rate limit exceeded. Waiting before retry...
⏳ Waiting 65 seconds for rate limit to reset...
Retry attempt 2/3...
```

---

### Hunter.io Errors

**Rate Limit (429)**:
```typescript
if (error.response?.status === 429) {
  console.error(`Hunter.io rate limit exceeded`)
}
```
No automatic retry. Returns null/0 credits.

**Authentication Error (401)**:
```typescript
if (error.response?.status === 401) {
  console.error(`Hunter.io authentication failed - check API key`)
}
```

**Other Errors**:
```typescript
console.error(`Error finding contact:`, error.message)
```

All errors return gracefully to allow processing to continue.

---

### Property Processing Errors

**Invalid Property Data**:
```
Skipping: Invalid property data
```
Adds property to output with empty contacts array.

**No Company Found**:
```
Skipping: No valid company found
```
Adds property to output with empty contacts array.

**No Contacts Found**:
```
No contacts found by AI
```
Adds property to output with empty contacts array.

---

## Configuration Options

### Environment Variables (.env)

```bash
# Required
ANTHROPIC_API_KEY=sk-ant-api03-...
HUNTER_API_KEY=f2cc059f...

# Optional - AI Model Selection
AI_MODEL=claude-sonnet-4-20250514
# AI_MODEL=claude-opus-4-20250514      # More powerful, slower, expensive
# AI_MODEL=claude-3-5-haiku-20241022   # Faster, cheaper, less accurate

# Optional - Credit Control
ENABLE_EMAIL_VALIDATION=false    # Verify Claude-found emails (0.5 credits)
ENABLE_EMAIL_ENRICHMENT=false    # Get LinkedIn/phone from Hunter (1 credit)

# Optional - Debug & Testing
DEBUG_MODE=false                 # Verbose logging
MAX_ROWS=5                       # Limit rows for testing
ROW_OFFSET=0                     # Skip first N rows (0 = start from first data row)
```

---

### Runtime Behavior

**Rate Limiting**:
- 10 seconds between companies (within same property)
- 60 seconds between properties
- 1 second between Hunter.io calls
- Automatic retry on Anthropic rate limits

**Web Search**:
- Up to 5 searches per company (increased from 3)
- Searches company website, LinkedIn, news articles, directories
- Consumes ~7,000-12,000 tokens per request

**Multi-Company Processing**:
- Searches both Owner AND Developer companies (if both valid)
- Aggregates all contacts into single array per property
- Each contact tagged with `companySource` ("Owner" or "Developer")

**Validation**:
- Rejects placeholder names ("John Doe", "Unknown")
- Requires first + last name (2+ parts)
- Validates email addresses if enabled

---

## Output Format

### JSON Structure

```json
[
  {
    "property": {
      "propertyAddress": "123 Main St",
      "propertyName": "The View at Castle Rock",
      "city": "Castle Rock",
      "state": "CO",
      "zip": "80104",
      "buildingStatus": "Existing",
      "yearBuilt": 2019,
      "class": "A",
      "units": 300,
      "ownerName": "Block Real Estate Services LLC",
      "developerName": "",
      "propertyManagerName": ""
    },
    "contacts": [
      {
        "fullName": "Scott M. Cordes",
        "role": "Executive Vice President/Chief Operating Officer",
        "email": "scordes@blockllc.com",
        "phone": "816.932.5594",
        "linkedinUrl": "https://www.linkedin.com/in/scottcordes/",
        "companyName": "Block Real Estate Services LLC",
        "companySource": "Owner"
      }
    ]
  }
]
```

### File Naming

Format: `enriched_properties_YYYY-MM-DD_HH-MM-SS.json`

Example: `enriched_properties_2025-10-07_18-17-28.json`

Location: `output/` directory

---

## Performance Characteristics

### Timing (5 Properties)

**WITH multi-company search (Owner + Developer)**:

- Property 1 Company 1 (Owner): ~25 seconds (Claude + Hunter.io calls)
- Delay: 10 seconds
- Property 1 Company 2 (Developer): ~25 seconds
- Delay: 60 seconds (between properties)
- Property 2: ~60 seconds (2 companies @ 25s each + 10s delay)
- Delay: 60 seconds
- ... (repeat)

**Per Property** (assuming 2 companies each):
- Company processing: ~50-60 seconds (2 companies × 25-30s each)
- Inter-company delay: 10 seconds
- Inter-property delay: 60 seconds
- **Total per property**: ~120-130 seconds (~2 minutes)

**Total for 5 properties**: ~10-11 minutes

**Extrapolation**:
- 100 properties: ~200-220 minutes (~3.5-4 hours)
- 1000 properties: ~2000-2200 minutes (~33-37 hours)

**Note**: If properties have only 1 company (not 2), timing will be faster (~1 minute per property)

---

### Token Usage (Anthropic)

Per COMPANY with web search (5 searches max):
- Input: ~7,000-12,000 tokens
- Output: ~400-600 tokens (increased with more contacts)

Per PROPERTY with 2 companies:
- Input: ~14,000-24,000 tokens
- Output: ~800-1200 tokens

Per minute limit: 30,000 input tokens

**Why 60 second delay between properties?**
- With 2 companies per property, we use ~14,000-24,000 tokens
- This can hit rate limits with back-to-back properties
- 60 seconds ensures we stay safely under the 30,000/minute limit
- Even if requests spike to 12,000 tokens per company

---

### Credit Usage (Hunter.io)

**Average per contact**: 1.4 credits (both features enabled)

**Average per property**: 2.8 credits (assuming ~2 contacts per property)

**For 1000 properties**:
- Estimated contacts: 2000
- Estimated credits: 2,800
- Cost at $49/1000 credits: ~$137

---

## Common Issues & Troubleshooting

### Issue 1: Rate Limit Exceeded (429)

**Symptoms**:
```
Error calling Anthropic API: RateLimitError: 429
```

**Causes**:
- Too many tokens in 1 minute
- 60 second delay not sufficient
- Web search results very large

**Solutions**:
1. Increase delay to 90 or 120 seconds
2. Reduce `max_uses` for web search from 5 to 3 or 2
3. Reduce `max_tokens` from 4096 to 2048
4. Reduce contact target from "up to 5" to "up to 3"
5. Use faster model (Haiku instead of Sonnet)
6. Disable multi-company search (modify code to use only Owner)
7. Upgrade Anthropic plan for higher limits

**Automatic Handling**:
- Script will wait for rate limit reset
- Retry up to 3 times
- If still failing, skip property

---

### Issue 2: No Contacts Found

**Symptoms**:
```
No contacts found by AI
```

**Causes**:
- Company not found on web
- Company has no public team pages
- Web search disabled
- Rate limit hit

**Solutions**:
1. Enable DEBUG_MODE to see Claude's response
2. Try different model (Opus is more thorough)
3. Manually verify company exists online

---

### Issue 3: Invalid Emails

**Symptoms**:
```
⚠ Claude-found email invalid, using Hunter.io Email Finder...
```

**Causes**:
- Claude guessed email pattern
- Old/outdated email on website
- Email format changed

**Solution**:
- ENABLE_EMAIL_VALIDATION=true (default behavior)
- Hunter.io will find correct email

---

### Issue 4: Hunter.io 400 Errors

**Symptoms** (OLD - FIXED):
```
Error enriching email: Request failed with status code 400
```

**Cause**:
- Wrong API endpoint (was using `/email-finder` instead of `/people/find`)

**Fix**:
- Updated to correct endpoint in `hunterService.ts:206`
- Changed `data.linkedin` to `data.linkedin_url`

---

### Issue 5: Wrong Company Domain

**Symptoms**:
```
Found domain: valuebuilders.com.br
No email found for Joe Ferguson
```

**Cause**:
- Hunter.io found wrong company (Brazilian company instead of US)
- Common name collision

**Solutions**:
- No automatic fix
- Consider adding country/location to domain search
- Claude's web search usually finds correct emails directly

---

## Future Enhancements

### Potential Improvements

1. **Parallel Processing**
   - Process multiple properties concurrently
   - Respect rate limits with queue
   - 5x-10x speed improvement

2. **Smart Rate Limiting**
   - Track token usage in real-time
   - Adjust delays dynamically
   - Minimize wait times

3. **Better Company Matching**
   - Add location context to domain search
   - Verify company domain with Claude
   - Reduce wrong company matches

4. **Resume Support**
   - Save progress after each property
   - Resume from last checkpoint on error
   - Important for large datasets

5. **CSV Output Option**
   - Flatten nested structure
   - One row per contact
   - Easier for some users

6. **Email Pattern Learning**
   - Track successful email patterns per domain
   - Predict emails for other employees
   - Reduce API calls

7. **LinkedIn Scraping**
   - Use LinkedIn Sales Navigator API
   - Get more reliable contact data
   - Higher quality but more expensive

8. **Caching**
   - Cache company domains
   - Cache person lookups
   - Reduce duplicate API calls

9. **Batch Processing**
   - Group multiple names from same company
   - Single domain search for all
   - Reduce credits per contact

10. **Quality Scores**
    - Track confidence per contact
    - Flag low-quality data
    - Allow filtering in output

---

## Conclusion

This script orchestrates a complex multi-step process:

1. **Read** property data from XLSX (with optional row offset for pagination)
2. **Collect** multiple target companies per property (Owner + Developer)
3. **Loop** through each company separately
4. **Search** the web with Claude AI to find up to 5 key people per company (5 web searches each)
5. **Enrich** contact data with Hunter.io APIs
6. **Validate** emails for accuracy
7. **Aggregate** contacts from all companies into single array
8. **Track** costs and credit usage (2x due to multi-company search)
9. **Output** structured JSON data

The hybrid approach (Claude + Hunter.io) maximizes data quality while managing costs. Claude's web search with 5 searches per company finds people and roles that Hunter.io might miss, while Hunter.io provides validated contact information that Claude can't guarantee.

The multi-company search approach (Owner + Developer) significantly increases contact discovery at the cost of roughly 2x API usage and processing time. The retry logic and rate limiting ensure reliability even with API limits, and the modular architecture makes it easy to add new features or swap out components.

**Key Trade-offs**:
- More contacts per property (5-10 vs 2-3)
- Higher costs (~2x for both Claude and Hunter.io)
- Longer processing time (~2 minutes per property vs ~1 minute)
- Better phone number quality (mobile/cell prioritized over office)
