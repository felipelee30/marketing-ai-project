import * as XLSX from 'xlsx';
import path from 'path';
import { logger } from '../utils/logger';

/**
 * Service for reading and parsing XLSX files
 */
export class XlsxReaderService {
  /**
   * Read an XLSX file and return its contents as JSON
   * @param filePath - Absolute or relative path to the XLSX file
   * @param sheetName - Optional sheet name. If not provided, reads the first sheet
   * @returns Array of row objects
   */
  readFile(filePath: string, sheetName?: string): any[] {
    try {
      logger.debug(`Reading XLSX file: ${filePath}`);

      // Read the file
      const workbook = XLSX.readFile(filePath);

      // Get sheet name
      const sheet = sheetName || workbook.SheetNames[0];
      logger.debug(`Reading sheet: ${sheet}`);

      // Check if sheet exists
      if (!workbook.Sheets[sheet]) {
        throw new Error(`Sheet "${sheet}" not found in workbook`);
      }

      // Convert to JSON
      const worksheet = workbook.Sheets[sheet];
      const data = XLSX.utils.sheet_to_json(worksheet);

      logger.debug(`Successfully read ${data.length} rows from ${path.basename(filePath)}`);

      return data;
    } catch (error) {
      logger.error(`Error reading XLSX file: ${error}`);
      throw error;
    }
  }

  /**
   * Get all sheet names from an XLSX file
   * @param filePath - Path to the XLSX file
   * @returns Array of sheet names
   */
  getSheetNames(filePath: string): string[] {
    try {
      const workbook = XLSX.readFile(filePath);
      return workbook.SheetNames;
    } catch (error) {
      logger.error(`Error reading XLSX file: ${error}`);
      throw error;
    }
  }

  /**
   * Read specific rows from an XLSX file
   * @param filePath - Path to the XLSX file
   * @param offset - Number of rows to skip (default: 0)
   * @param limit - Maximum number of rows to read (optional)
   * @param sheetName - Optional sheet name
   * @returns Array of row objects
   */
  readRows(
    filePath: string,
    offset: number = 0,
    limit?: number,
    sheetName?: string
  ): any[] {
    const allData = this.readFile(filePath, sheetName);

    if (limit !== undefined) {
      return allData.slice(offset, offset + limit);
    }

    return allData.slice(offset);
  }
}
