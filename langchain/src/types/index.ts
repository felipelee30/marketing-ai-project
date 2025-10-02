export interface AgentConfig {
  anthropicApiKey: string;
  modelName?: string;
  browserHeadless?: boolean;
  browserTimeout?: number;
  maxNavigationDepth?: number;
  maxIterations?: number;
  logLevel?: 'debug' | 'info' | 'warn' | 'error';
}

export interface NavigationTask {
  startUrl: string;
  query: string;
  maxDepth?: number;
}

export interface PageElement {
  type: 'link' | 'button' | 'form' | 'text';
  text: string;
  href?: string;
  selector: string;
  relevanceScore?: number;
}

export interface PageAnalysis {
  url: string;
  title: string;
  elements: PageElement[];
  textContent: string;
  metadata: Record<string, unknown>;
}

export interface NavigationAction {
  type: 'click' | 'goto' | 'scroll' | 'extract';
  target?: string;
  url?: string;
  reason: string;
}

export interface ScrapedData {
  url: string;
  title: string;
  content: unknown;
  timestamp: string;
  metadata: Record<string, unknown>;
  navigationPath: string[];
}

export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
  metadata?: Record<string, unknown>;
}