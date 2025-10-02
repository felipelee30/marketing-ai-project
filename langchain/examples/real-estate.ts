import dotenv from 'dotenv';
import { NavigationAgent } from '../src/agents/navigation.agent.js';
import { defaultConfig } from '../src/config/agent.config.js';
import { logger } from '../src/utils/logger.js';

dotenv.config();

async function main() {
  logger.info('Real Estate Data Collection Example');

  const agent = new NavigationAgent(defaultConfig);

  try {
    await agent.initialize();

    // Example 1: Bisnow - Real Estate News
    const bisnowTask = {
      startUrl: 'https://www.bisnow.com/',
      query:
        'Find recent news about new real estate launches, development projects, and construction announcements',
      maxDepth: 3,
    };

    logger.info('Task 1: Scraping Bisnow for real estate launches');
    const bisnowResult = await agent.run(bisnowTask);

    console.log('\n=== BISNOW RESULTS ===');
    console.log(`Title: ${bisnowResult.title}`);
    console.log(`URL: ${bisnowResult.url}`);
    console.log(`Navigation Path: ${bisnowResult.navigationPath.join(' -> ')}`);
    console.log('\nExtracted Data:');
    console.log(JSON.stringify(bisnowResult.content, null, 2));
    console.log('=====================\n');

    // You can add more examples here
    // Example 2: Another real estate website
    // const task2 = {
    //   startUrl: 'https://www.commercialobserver.com/',
    //   query: 'Find commercial real estate deals and leasing news',
    //   maxDepth: 3,
    // };

    logger.info('Example completed successfully');
  } catch (error) {
    logger.error('Example failed', error);
    process.exit(1);
  } finally {
    await agent.cleanup();
  }
}

main().catch((error) => {
  logger.error('Unhandled error', error);
  process.exit(1);
});