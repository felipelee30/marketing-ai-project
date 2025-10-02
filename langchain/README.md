# LangChain Autonomous Navigator

An intelligent web navigation agent built with LangChain, Claude (Anthropic), and Playwright that autonomously navigates websites to find and extract requested data.

## Overview

This project uses LangChain's ReAct agent pattern with Claude AI combined with custom tools to create an autonomous web navigator. Given a starting URL and a query, the agent will:

1. Analyze web pages to identify navigation options
2. Make intelligent decisions about which links to follow using Claude's reasoning
3. Navigate through the website systematically
4. Extract relevant data when found

## Features

- **Autonomous Navigation**: Agent decides how to navigate based on page content and query
- **Intelligent Decision Making**: Uses Claude 3.5 Sonnet to reason about navigation paths
- **Custom Tools**:
  - `analyze_page`: Extracts all clickable elements and page structure
  - `navigate`: Performs navigation actions (goto URL, click elements)
  - `extract_data`: Extracts structured data from pages
- **Browser Automation**: Powered by Playwright for reliable web interaction
- **Configurable**: Extensive configuration options for agent behavior

## Project Structure

```
langchain/
├── src/
│   ├── agents/
│   │   └── navigation.agent.ts    # Main LangChain agent
│   ├── tools/
│   │   ├── page-analyzer.tool.ts  # Page analysis tool
│   │   ├── navigation.tool.ts     # Navigation tool
│   │   └── extractor.tool.ts      # Data extraction tool
│   ├── services/
│   │   └── browser.service.ts     # Playwright browser service
│   ├── config/
│   │   └── agent.config.ts        # Configuration
│   ├── utils/
│   │   └── logger.ts              # Logging utility
│   ├── types/
│   │   └── index.ts               # TypeScript types
│   └── index.ts                   # Entry point
├── examples/
│   └── real-estate.ts             # Example usage
├── package.json
├── tsconfig.json
├── .env.example
└── .gitignore
```

## Installation

1. **Install dependencies**:
   ```bash
   cd langchain
   pnpm install
   ```

2. **Install Playwright browsers**:
   ```bash
   pnpm exec playwright install chromium
   ```

3. **Set up environment variables**:
   ```bash
   cp .env.example .env
   ```

   Edit `.env` and add your Anthropic API key:
   ```env
   ANTHROPIC_API_KEY=your_anthropic_api_key_here
   BROWSER_HEADLESS=false
   MAX_NAVIGATION_DEPTH=5
   ```

## Usage

### Basic Usage

Run the main application:
```bash
pnpm dev
```

### Run Example

Run the real estate example:
```bash
pnpm example:realestate
```

### Programmatic Usage

```typescript
import { NavigationAgent } from './src/agents/navigation.agent.js';
import { defaultConfig } from './src/config/agent.config.js';

const agent = new NavigationAgent(defaultConfig);

await agent.initialize();

const result = await agent.run({
  startUrl: 'https://www.bisnow.com/',
  query: 'Find new real estate launches and developments',
  maxDepth: 3,
});

console.log(result);

await agent.cleanup();
```

## Configuration

Configure the agent behavior through environment variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `ANTHROPIC_API_KEY` | Anthropic API key (required) | - |
| `CLAUDE_MODEL` | Claude model to use | `claude-3-5-sonnet-20241022` |
| `BROWSER_HEADLESS` | Run browser in headless mode | `false` |
| `BROWSER_TIMEOUT` | Browser timeout in ms | `30000` |
| `MAX_NAVIGATION_DEPTH` | Maximum navigation depth | `5` |
| `MAX_ITERATIONS` | Maximum agent iterations | `10` |
| `LOG_LEVEL` | Logging level | `info` |

## How It Works

1. **Initialization**: The agent initializes a browser instance and sets up LangChain tools
2. **Navigation Start**: Agent navigates to the provided start URL
3. **Page Analysis**: Uses `analyze_page` tool to understand available navigation options
4. **Decision Making**: LLM reasons about which links are most relevant to the query
5. **Navigation**: Agent uses `navigate` tool to follow promising paths
6. **Data Extraction**: When relevant content is found, `extract_data` tool collects the information
7. **Result**: Returns structured data with navigation path and metadata

## Tools

### PageAnalyzerTool
- Analyzes current page structure
- Extracts links, buttons, and text content
- Returns up to 50 most relevant elements

### NavigationTool
- Supports `goto` (navigate to URL) and `click` (click element) actions
- Handles navigation failures gracefully
- Returns current URL after navigation

### ExtractorTool
- Extracts structured data based on query
- Can target specific CSS selectors
- Returns up to 20 data items with metadata

## Examples

### Real Estate Launches
```typescript
const task = {
  startUrl: 'https://www.bisnow.com/',
  query: 'Find new real estate launches, developments, and construction projects',
  maxDepth: 3,
};
```

### Tech Startup Funding
```typescript
const task = {
  startUrl: 'https://techcrunch.com/',
  query: 'Find recent AI startup funding announcements',
  maxDepth: 3,
};
```

## Development

### Build
```bash
pnpm build
```

### Run Built Version
```bash
pnpm start
```

### Lint
```bash
pnpm lint
```

## Tips

- Start with `BROWSER_HEADLESS=false` to see what the agent is doing
- Adjust `MAX_NAVIGATION_DEPTH` based on how deep you need to navigate
- Use specific queries for better results
- Monitor the logs to understand agent decision-making

## License

ISC