# AI-Powered Real Estate Development Scraper

An intelligent web scraping system that uses AI (Anthropic Claude or OpenAI GPT) to discover and extract detailed information about new real estate development projects from news websites and developer pages.

## Features

- 🤖 **AI-Powered Discovery**: Uses Claude/GPT to identify relevant project links and extract development data
- 🏗️ **Real Estate Focused**: Specialized prompts for finding new construction projects, developments, and launches
- 🔍 **Multi-Step Crawling**: Discovers article links, then extracts detailed project information
- 📞 **Contact Extraction**: Automatically finds phone numbers, emails, websites, and contact forms
- 🔄 **Smart Navigation**: Handles dynamic content and JavaScript-heavy websites
- 📊 **Multiple Output Formats**: Save results as JSON, CSV, or Markdown
- 🎯 **TypeScript Support**: Full type safety and modern development experience

## Prerequisites

- Node.js 18+
- pnpm package manager
- Anthropic API key (recommended) or OpenAI API key

## Installation

1. Clone the repository:
```bash
git clone <your-repo-url>
cd scrapegraphai
```

2. Install dependencies:
```bash
pnpm install
```

3. Install Playwright browsers:
```bash
pnpm exec playwright install
```

4. Configure environment variables:
```bash
cp .env.example .env
# Edit .env and add your API keys
```

## Environment Variables

Required:
- `ANTHROPIC_API_KEY`: Your Anthropic API key (recommended)
- `OPENAI_API_KEY`: Your OpenAI API key (alternative to Anthropic)

Optional:
- `AI_PROVIDER`: `anthropic` or `openai` (auto-detected if not set)
- `AI_MODEL`: Model to use (defaults: `claude-3-5-haiku-20241022` or `gpt-4o-mini`)
- `LOG_LEVEL`: `error`, `warn`, `info`, or `debug`
- `HEADLESS_BROWSER`: `true` or `false` (default: true)
- `TIMEOUT_MS`: Request timeout in milliseconds (default: 30000)
- `MAX_RETRIES`: Maximum retry attempts (default: 3)
- `MAX_CONTENT_LENGTH`: Max content length to send to AI (default: 15000)
- `OUTPUT_DIR`: Directory for saving results (default: ./output)
- `OUTPUT_FORMAT`: `json`, `csv`, or `md` (default: json)

## Project Structure

```
├── src/
│   ├── config/
│   │   └── scraper.config.ts    # AI prompts and configuration
│   ├── scrapers/
│   │   └── scraper.ts            # Main scraper with multi-step logic
│   ├── services/
│   │   ├── ai.service.ts         # AI provider integration (Anthropic/OpenAI)
│   │   ├── navigation.service.ts # Browser automation with Playwright
│   │   └── storage.service.ts    # File saving (JSON/CSV/MD)
│   ├── types/
│   │   └── index.ts              # TypeScript type definitions
│   ├── utils/
│   │   └── logger.ts             # Logging utility
│   └── index.ts                  # Main entry point
├── output/                       # Scraped data saved here
├── .env                          # Environment variables (gitignored)
└── package.json
```

## Usage

### Run the Scraper

```bash
pnpm dev
```

This will scrape Bisnow.com for new real estate development projects.

### Run Without Watch Mode

```bash
npx tsx src/index.ts
```

### Customize Targets

Edit `src/index.ts` to change the URLs and queries:

```typescript
const targets = [
  {
    url: "https://www.bisnow.com/",
    query: "Find new real estate launches, developments, and construction projects",
  },
  {
    url: "https://therealdeal.com/",
    query: "Find new construction projects and developments",
  },
];
```

## How It Works

### Multi-Step Scraping Process

1. **Discovery Phase**: AI analyzes homepage to find article links about new developments
2. **Extraction Phase**: AI extracts detailed information from each article:
   - Project name
   - Developer
   - Status (Pre-Launch, Under Construction, etc.)
   - Property types
   - Location
   - Description
   - Contact information (phone, email, website, forms)
   - Source URL

3. **Data Saving**: Results saved to `output/` directory in your chosen format

### Output Example

```json
{
  "url": "https://www.bisnow.com/",
  "title": "Real Estate Developments: Find new real estate...",
  "developments": [
    {
      "projectName": "Siro Brickell",
      "developer": "Dubai Hospitality Group",
      "status": "Pre-Launch",
      "propertyTypes": ["Apartment"],
      "location": "Brickell, Miami, FL",
      "description": "Luxury condo-hotel development...",
      "contacts": [
        {
          "type": "Website",
          "value": "https://sirobrickell.com"
        },
        {
          "type": "Phone",
          "value": "+1-305-555-1234"
        }
      ],
      "sourceUrl": "https://www.bisnow.com/south-florida/news/..."
    }
  ],
  "metadata": {
    "pagesVisited": 3,
    "totalDevelopments": 1,
    "provider": "anthropic",
    "model": "claude-sonnet-4-20250514"
  }
}
```

## Configuration

### Scraper Settings

Edit `src/config/scraper.config.ts` to customize:

- **AI prompts**: Modify the extraction logic and instructions
- **Default config**: Change timeouts, retry logic, output formats
- **Provider selection**: Switch between Anthropic and OpenAI

### Depth and Crawling Limits

In `src/scrapers/scraper.ts`, line 48:

```typescript
const maxDepth = 6; // Maximum pages to crawl per session
```

Adjust this to control how many pages are visited.

## API Reference

### Scraper Class

```typescript
const scraper = new Scraper(config);

// Initialize browser (called once)
await scraper.initialize();

// Scrape with multi-step crawling
const result = await scraper.scrape(url, query);

// Cleanup browser
await scraper.cleanup();
```

### StorageService Class

```typescript
const storage = new StorageService('./output', 'json');

// Save scraped data
const filepath = await storage.save(scrapedData);
```

## Development Scripts

```bash
# Run in watch mode (auto-restart on changes)
pnpm dev

# Run once
npx tsx src/index.ts

# Run with debug logging
LOG_LEVEL=debug pnpm dev
```

## Troubleshooting

### Common Issues

1. **"API key is required"**
   - Make sure `.env` file exists with `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`

2. **Browser not launching**
   - Run `pnpm exec playwright install chromium`

3. **Timeout errors**
   - Increase `TIMEOUT_MS` in `.env`
   - Check your internet connection
   - Site might be blocking automated requests (try `HEADLESS_BROWSER=false`)

4. **No developments found**
   - Enable debug logging: `LOG_LEVEL=debug pnpm dev`
   - Check if AI is receiving article links in the logs
   - Site structure might have changed - update prompts in `scraper.config.ts`

5. **Rate limiting (Anthropic/OpenAI)**
   - Reduce `MAX_CONTENT_LENGTH` to send less content per request
   - Add delays between requests
   - Upgrade your API plan

## Tips for Better Results

1. **Use Claude Sonnet for better accuracy** (set `AI_MODEL=claude-sonnet-4-20250514`)
2. **Enable debug logging** to see what the AI is analyzing
3. **Adjust prompts** in `scraper.config.ts` for your specific use case
4. **Test with headless=false** to see what the browser is doing
5. **Start with low maxDepth** (3-4) and increase as needed

## License

ISC License

## Acknowledgments

- [Anthropic Claude](https://www.anthropic.com/) for AI analysis
- [OpenAI](https://openai.com/) for GPT models
- [Playwright](https://playwright.dev/) for browser automation
