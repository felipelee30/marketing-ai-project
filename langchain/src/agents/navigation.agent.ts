import { ChatAnthropic } from '@langchain/anthropic';
import { AgentExecutor, createReactAgent } from 'langchain/agents';
import { PromptTemplate } from '@langchain/core/prompts';
import { BrowserService } from '../services/browser.service.js';
import { PageAnalyzerTool } from '../tools/page-analyzer.tool.js';
import { NavigationTool } from '../tools/navigation.tool.js';
import { ExtractorTool } from '../tools/extractor.tool.js';
import { AgentConfig, NavigationTask, ScrapedData } from '../types/index.js';
import { logger } from '../utils/logger.js';
import { validateConfig } from '../config/agent.config.js';

export class NavigationAgent {
  private config: AgentConfig;
  private browserService: BrowserService;
  private llm: ChatAnthropic;
  private agentExecutor: AgentExecutor | null = null;
  private navigationPath: string[] = [];

  constructor(config: AgentConfig) {
    validateConfig(config);
    this.config = config;
    this.browserService = new BrowserService(config);
    this.llm = new ChatAnthropic({
      modelName: config.modelName || 'claude-3-5-sonnet-20241022',
      temperature: 0,
      anthropicApiKey: config.anthropicApiKey,
    });
  }

  async initialize(): Promise<void> {
    logger.info('Initializing Navigation Agent');

    await this.browserService.initialize();

    // Create tools
    const tools = [
      new PageAnalyzerTool(this.browserService),
      new NavigationTool(this.browserService),
      new ExtractorTool(this.browserService),
    ];

    // Create the agent prompt
    const prompt = PromptTemplate.fromTemplate(`
You are an intelligent web navigation agent. Your task is to navigate websites autonomously
to find and extract specific information based on user queries.

CAPABILITIES:
- analyze_page: Analyze the current page to see all available links, buttons, and content
- navigate: Navigate to URLs or click elements on the page
- extract_data: Extract structured data from the current page

INSTRUCTIONS:
1. Start by analyzing the current page to understand what navigation options are available
2. Based on the query, identify which links or buttons are most relevant to explore
3. Navigate through the website systematically, following promising paths
4. When you find relevant content, use extract_data to collect the information
5. Keep track of your navigation depth - don't go too deep without finding results
6. Be strategic: prioritize links that match the query keywords

IMPORTANT RULES:
- Always explain your reasoning before taking actions
- Stay focused on the user's query
- Don't get stuck in loops - if you've visited a page, don't revisit it
- Extract data when you find relevant pages, don't just navigate endlessly
- If navigation fails or an element is not found, try alternative approaches

Current navigation depth: {navigation_depth}/{max_depth}
Visited URLs: {visited_urls}

User Query: {input}

{agent_scratchpad}
`);

    // Create the ReAct agent
    const agent = await createReactAgent({
      llm: this.llm,
      tools,
      prompt,
    });

    // Create agent executor
    this.agentExecutor = new AgentExecutor({
      agent,
      tools,
      maxIterations: this.config.maxIterations || 10,
      verbose: this.config.logLevel === 'debug',
      handleParsingErrors: true,
    });

    logger.info('Navigation Agent initialized');
  }

  async run(task: NavigationTask): Promise<ScrapedData> {
    if (!this.agentExecutor) {
      throw new Error('Agent not initialized. Call initialize() first.');
    }

    logger.info('Starting navigation task', { task });

    this.navigationPath = [];

    try {
      // Navigate to start URL
      await this.browserService.navigateTo(task.startUrl);
      this.navigationPath.push(task.startUrl);

      // Run the agent
      const result = await this.agentExecutor.invoke({
        input: task.query,
        navigation_depth: this.navigationPath.length,
        max_depth: task.maxDepth || this.config.maxNavigationDepth || 5,
        visited_urls: this.navigationPath.join(', '),
      });

      const currentUrl = await this.browserService.getCurrentUrl();
      const title = await this.browserService.getPageTitle();

      const scrapedData: ScrapedData = {
        url: currentUrl,
        title,
        content: result.output,
        timestamp: new Date().toISOString(),
        metadata: {
          startUrl: task.startUrl,
          query: task.query,
          navigationDepth: this.navigationPath.length,
          steps: result.intermediateSteps?.length || 0,
        },
        navigationPath: this.navigationPath,
      };

      logger.info('Navigation task completed successfully');

      return scrapedData;
    } catch (error) {
      logger.error('Navigation task failed', error);
      throw error;
    }
  }

  async cleanup(): Promise<void> {
    logger.info('Cleaning up Navigation Agent');
    await this.browserService.cleanup();
  }
}