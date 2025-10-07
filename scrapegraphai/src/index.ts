import dotenv from "dotenv";
import { Scraper } from "./scrapers/scraper";
import { defaultConfig } from "./config/scraper.config";
import { logger } from "./utils/logger";
import { StorageService } from "./services/storage.service";

dotenv.config();

async function main() {
  logger.info("Starting AI Web Scraper Application");
  logger.info(`Using ${defaultConfig.provider?.toUpperCase()} with model: ${defaultConfig.model}`);

  const scraper = new Scraper(defaultConfig);
  const storage = new StorageService(
    defaultConfig.outputDir,
    defaultConfig.outputFormat
  );

  try {
    await scraper.initialize();

    const targets = [
      {
        url: "https://www.bisnow.com/",
        query:
          "Find new real estate launches, developments, and construction projects",
      },
      {
        url: "https://www.costar.com/",
        query:
          "Find new real estate launches, developments, and construction projects",
      },
      {
        url: "https://propmodo.com/",
        query:
          "Find new real estate launches, developments, and construction projects",
      },
    ];

    logger.info("Running scraping targets...");

    for (const target of targets) {
      logger.info(`\nScraping: ${target.url}`);
      logger.info(`Query: ${target.query}`);

      try {
        const result = await scraper.scrape(target.url, target.query);

        // Print summary to console
        console.log("\n=== Scraping Result ===");
        console.log(`URL: ${result.url}`);
        console.log(`Title: ${result.title}`);
        console.log(`Timestamp: ${result.timestamp}`);
        console.log(`Items found: ${result.content?.length || 0}`);
        console.log("Metadata:", result.metadata);
        console.log("======================\n");

        // Save to file
        const filepath = await storage.save(result);
        console.log(`✓ Data saved to: ${filepath}\n`);
      } catch (error) {
        logger.error(`Failed to scrape ${target.url}`, error);
      }
    }
  } catch (error) {
    logger.error("Application error", error);
    process.exit(1);
  } finally {
    await scraper.cleanup();
    logger.info("Application shutdown complete");
  }
}

if (require.main === module) {
  main().catch((error) => {
    logger.error("Unhandled error", error);
    process.exit(1);
  });
}

export { Scraper } from "./scrapers/scraper";
export { AIService } from "./services/ai.service";
export { NavigationService } from "./services/navigation.service";
export * from "./types";
