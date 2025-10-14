# AI Lookup Contact Finder

Automated contact discovery tool for real estate properties. Finds marketing, sales, and development contacts for property owners and developers using a multi-phase search strategy.

## Search Strategy

The tool uses a 4-phase approach to maximize contact discovery:

### Phase 1: Hunter.io Company Search
- Searches Hunter.io by company name with job title filters (marketing, sales, CEO, etc.)
- If fewer than 2 contacts found, retries without filters for broader results
- Best for well-known companies with established web presence

### Phase 2: Claude AI Fallback
- Triggered when Hunter.io returns no results
- Uses Claude AI with web search to find company email addresses
- Searches across LinkedIn, company websites, and public databases
- Extracts unique email domains for next phase

### Phase 3: Hunter.io Domain Search
- Searches Hunter.io using domains extracted from Claude's findings
- Enriches contacts with full profiles (name, position, LinkedIn, phone)
- Applies same retry logic (removes job filters if <2 results)

### Phase 4: Direct Email Fallback
- If domain search fails, uses Claude's raw email addresses directly
- Ensures no company is left without results when possible

## Features

- **Smart Retry Logic**: Automatically retries searches without job title filters when results are limited
- **Deduplication**: Removes duplicate contacts by email address
- **Company Matching**: Skips duplicate searches when owner/developer are the same company
- **Rate Limiting**: Automatic delays between API calls to avoid rate limits
- **Statistics Tracking**: Detailed execution metrics (success rate, API calls, retries)

## Setup

1. Install dependencies:
```bash
pnpm install
```

2. Configure environment variables in `.env`:
```env
ANTHROPIC_API_KEY=your_key_here
HUNTER_API_KEY=your_key_here
AI_MODEL=claude-sonnet-4-20250514
MAX_ROWS=999
DEBUG_MODE=true
```

3. Place your Excel file in `input/100_ai_lookup.xlsx`

## Usage

```bash
pnpm start
```

## Output

The tool generates three files in the `output/` directory:

- **`contacts_[timestamp].json`** - Complete results with metadata, statistics, and all contact details
- **`contacts_[timestamp].txt`** - Formatted text output with execution summary and contact lists
- **`log_[timestamp].txt`** - Detailed execution logs with timestamps

### Summary Statistics Include:
- Total properties processed
- Properties with/without contacts
- Hunter.io success rate
- Claude API calls made
- Retries performed
- Average time per row
- Total execution time
