import dotenv from 'dotenv';
import { NavigationAgent } from './agents/navigation.agent.js';
import { defaultConfig } from './config/agent.config.js';
import { logger } from './utils/logger.js';

dotenv.config();

async function main() {
  logger.info('Starting LangChain Autonomous Navigator');

  const agent = new NavigationAgent(defaultConfig);

  try {
    await agent.initialize();

    const task = {
      startUrl: 'https://www.bisnow.com/',
      query: 'Find new real estate launches, developments, and construction projects',
      maxDepth: 3,
    };

    logger.info('Running navigation task', { task });

    const result = await agent.run(task);

    console.log('\n=== Navigation Result ===');
    console.log(`URL: ${result.url}`);
    console.log(`Title: ${result.title}`);
    console.log(`Timestamp: ${result.timestamp}`);
    console.log(`Navigation Path: ${result.navigationPath.join(' -> ')}`);
    console.log('\nContent:');
    console.log(JSON.stringify(result.content, null, 2));
    console.log('\nMetadata:');
    console.log(JSON.stringify(result.metadata, null, 2));
    console.log('========================\n');

    logger.info('Navigation task completed successfully');
  } catch (error) {
    logger.error('Application error', error);
    process.exit(1);
  } finally {
    await agent.cleanup();
    logger.info('Application shutdown complete');
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    logger.error('Unhandled error', error);
    process.exit(1);
  });
}

export { NavigationAgent } from './agents/navigation.agent.js';
export { BrowserService } from './services/browser.service.js';
export * from './types/index.js';