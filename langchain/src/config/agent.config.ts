import { AgentConfig } from '../types/index.js';

export const defaultConfig: AgentConfig = {
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  modelName: process.env.CLAUDE_MODEL || 'claude-3-5-sonnet-20241022',
  browserHeadless: process.env.BROWSER_HEADLESS === 'true',
  browserTimeout: parseInt(process.env.BROWSER_TIMEOUT || '30000', 10),
  maxNavigationDepth: parseInt(process.env.MAX_NAVIGATION_DEPTH || '5', 10),
  maxIterations: parseInt(process.env.MAX_ITERATIONS || '10', 10),
  logLevel: (process.env.LOG_LEVEL as AgentConfig['logLevel']) || 'info',
};

export function validateConfig(config: AgentConfig): void {
  if (!config.anthropicApiKey) {
    throw new Error('ANTHROPIC_API_KEY is required in environment variables');
  }

  if (config.maxNavigationDepth && config.maxNavigationDepth < 1) {
    throw new Error('maxNavigationDepth must be at least 1');
  }

  if (config.maxIterations && config.maxIterations < 1) {
    throw new Error('maxIterations must be at least 1');
  }
}