import { config } from "../config";
import fs from "fs";

let logFilePath: string | null = null;

/**
 * Initialize the logger with a file path for log output
 * @param filepath - Path to the log file
 */
export function initLogger(filepath: string): void {
  logFilePath = filepath;

  // Create file with header
  const header = `=== Log started at ${new Date().toISOString()} ===\n\n`;
  fs.writeFileSync(logFilePath, header, "utf-8");
}

/**
 * Write a log entry to the file
 */
function writeToFile(level: string, ...args: any[]): void {
  if (!logFilePath) return;

  try {
    const timestamp = new Date().toISOString();
    const message = args
      .map((arg) => (typeof arg === "object" ? JSON.stringify(arg) : String(arg)))
      .join(" ");

    const logLine = `[${timestamp}] [${level}] ${message}\n`;
    fs.appendFileSync(logFilePath, logLine, "utf-8");
  } catch (error) {
    // Fail silently to avoid infinite loops if file writing fails
    console.error("Failed to write to log file:", error);
  }
}

export const logger = {
  debug: (...args: any[]) => {
    if (config.debugMode) {
      console.log("[DEBUG]", ...args);
      writeToFile("DEBUG", ...args);
    }
  },

  info: (...args: any[]) => {
    console.log("[INFO]", ...args);
    writeToFile("INFO", ...args);
  },

  warn: (...args: any[]) => {
    console.warn("[WARN]", ...args);
    writeToFile("WARN", ...args);
  },

  error: (...args: any[]) => {
    console.error("[ERROR]", ...args);
    writeToFile("ERROR", ...args);
  },
};
