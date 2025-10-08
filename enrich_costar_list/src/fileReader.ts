import ExcelJS from 'exceljs';
import path from 'path';
import fs from 'fs/promises';
import { PropertyData } from './types.js';

/**
 * Reads XLSX file from the input directory
 * @param inputDir - Directory containing the input files
 * @param maxRows - Maximum number of rows to read (for testing)
 * @param offset - Number of rows to skip before reading (default: 0)
 * @returns Array of property data objects
 */
export async function readXLSXFile(
  inputDir: string,
  maxRows: number = 0,
  offset: number = 0
): Promise<PropertyData[]> {
  try {
    // Find XLSX file in input directory
    const files = await fs.readdir(inputDir);
    const xlsxFile = files.find(file => file.endsWith('.xlsx'));

    if (!xlsxFile) {
      throw new Error(`No XLSX file found in ${inputDir}`);
    }

    const filePath = path.join(inputDir, xlsxFile);
    console.log(`Reading file: ${filePath}`);

    // Create workbook and load file
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);

    // Get first worksheet
    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new Error('No worksheet found in the XLSX file');
    }

    // Read headers from first row (skip the very first empty column)
    const headerRow = worksheet.getRow(1);
    const headers: string[] = [];

    headerRow.eachCell((cell, colNumber) => {
      // Skip first column (empty header)
      if (colNumber > 1) {
        headers.push(cell.value?.toString() || '');
      }
    });

    console.log(`Found ${headers.length} columns (excluding first empty column)`);
    console.log(`Total rows in file: ${worksheet.rowCount - 1}`);

    // Read data rows
    const properties: PropertyData[] = [];
    const totalDataRows = worksheet.rowCount - 1; // Subtract header row
    const startRow = 2 + offset; // Row 2 is first data row, add offset
    const availableRows = Math.max(0, totalDataRows - offset); // How many rows available after offset
    const rowsToRead = maxRows > 0 ? Math.min(maxRows, availableRows) : availableRows;
    const endRow = startRow + rowsToRead - 1;

    if (offset >= totalDataRows) {
      console.log(`Offset (${offset}) is greater than or equal to total data rows (${totalDataRows}). No rows to read.`);
      return [];
    }

    console.log(`Reading ${rowsToRead} rows starting from row ${startRow} (offset: ${offset})`);

    for (let rowNum = startRow; rowNum <= endRow; rowNum++) {
      const row = worksheet.getRow(rowNum);
      const property: any = {};

      // Map each cell to its header (starting from column 2)
      headers.forEach((header, index) => {
        const cellValue = row.getCell(index + 2).value;

        // Handle different cell value types
        if (cellValue === null || cellValue === undefined) {
          property[header] = '';
        } else if (typeof cellValue === 'object' && 'text' in cellValue) {
          // Rich text format
          property[header] = (cellValue as any).text || '';
        } else if (cellValue instanceof Date) {
          property[header] = cellValue.toISOString().split('T')[0];
        } else {
          property[header] = cellValue.toString();
        }
      });

      properties.push(property as PropertyData);
    }

    const offsetMsg = offset > 0 ? `, offset: ${offset}` : '';
    const limitMsg = maxRows > 0 ? `, limited to ${maxRows}` : '';
    console.log(`Successfully read ${properties.length} properties${offsetMsg}${limitMsg}`);
    return properties;

  } catch (error) {
    console.error('Error reading XLSX file:', error);
    throw error;
  }
}

/**
 * Validates that required fields exist in property data
 * @param property - Property data object
 * @returns true if valid, false otherwise
 */
export function validatePropertyData(property: PropertyData): boolean {
  const requiredFields = ['Property Name', 'City', 'State'];

  for (const field of requiredFields) {
    if (!property[field] || property[field].toString().trim() === '') {
      console.warn(`Property missing required field: ${field}`);
      return false;
    }
  }

  return true;
}
