import ExcelJS from 'exceljs';
import path from 'path';
import fs from 'fs/promises';
import { EnrichedPropertyData, EnrichedProperty } from './types.js';

/**
 * Writes enriched property data to an XLSX file
 * @param properties - Array of enriched property data
 * @param outputDir - Directory to write the output file
 * @param filename - Name of the output file (default: output.xlsx)
 */
export async function writeEnrichedData(
  properties: EnrichedPropertyData[],
  outputDir: string,
  filename: string = 'output.xlsx'
): Promise<string> {
  try {
    // Ensure output directory exists
    await fs.mkdir(outputDir, { recursive: true });

    const outputPath = path.join(outputDir, filename);
    console.log(`\nWriting enriched data to ${outputPath}...`);

    // Create a new workbook
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Enriched Properties');

    if (properties.length === 0) {
      throw new Error('No properties to write');
    }

    // Get all column names from the first property
    // This includes both original columns and new enrichment columns
    const allColumns = Object.keys(properties[0]);

    // Define enrichment columns (these are added at the end)
    const enrichmentColumns = [
      'Contact Company Name',
      'Contact Full Name',
      'Contact Role',
      'Contact Email',
      'Contact Phone',
      'Contact LinkedIn URL'
    ];

    // Separate original columns from enrichment columns
    const originalColumns = allColumns.filter(col => !enrichmentColumns.includes(col));

    // Combine in order: original columns first, then enrichment columns
    const orderedColumns = [...originalColumns, ...enrichmentColumns];

    // Set up columns in worksheet
    worksheet.columns = orderedColumns.map(col => ({
      header: col,
      key: col,
      width: getColumnWidth(col)
    }));

    // Style the header row
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE0E0E0' }
    };

    // Add data rows
    properties.forEach(property => {
      const row: any = {};
      orderedColumns.forEach(col => {
        row[col] = property[col] ?? '';
      });
      worksheet.addRow(row);
    });

    // Apply auto-filter to header row
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: orderedColumns.length }
    };

    // Freeze the header row
    worksheet.views = [
      { state: 'frozen', ySplit: 1 }
    ];

    // Highlight enrichment columns
    enrichmentColumns.forEach(colName => {
      const colIndex = orderedColumns.indexOf(colName) + 1;
      if (colIndex > 0) {
        const column = worksheet.getColumn(colIndex);
        column.eachCell((cell, rowNumber) => {
          if (rowNumber > 1) { // Skip header
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFF0F8FF' } // Light blue background
            };
          }
        });
      }
    });

    // Write file
    await workbook.xlsx.writeFile(outputPath);

    console.log(`Successfully wrote ${properties.length} enriched properties to ${outputPath}`);
    return outputPath;

  } catch (error) {
    console.error('Error writing enriched data:', error);
    throw error;
  }
}

/**
 * Determines appropriate column width based on column name
 * @param columnName - Name of the column
 * @returns Width in characters
 */
function getColumnWidth(columnName: string): number {
  // Wider columns for certain fields
  const wideColumns = ['Property Address', 'Property Name', 'Amenities', 'Features', 'Contact Email'];
  const mediumColumns = ['Contact Full Name', 'Contact Role', 'Contact Company Name', 'Contact LinkedIn URL'];

  if (wideColumns.includes(columnName)) {
    return 40;
  } else if (mediumColumns.includes(columnName)) {
    return 25;
  } else if (columnName.includes('Phone')) {
    return 18;
  } else {
    return 15;
  }
}

/**
 * Writes enriched property data to a JSON file
 * @param properties - Array of enriched properties with contacts
 * @param outputDir - Directory to write the output file
 * @param filename - Name of the output file (default: output.json)
 */
export async function writeEnrichedJSON(
  properties: EnrichedProperty[],
  outputDir: string,
  filename: string = 'output.json'
): Promise<string> {
  try {
    // Ensure output directory exists
    await fs.mkdir(outputDir, { recursive: true });

    const outputPath = path.join(outputDir, filename);
    console.log(`\nWriting enriched data to ${outputPath}...`);

    if (properties.length === 0) {
      throw new Error('No properties to write');
    }

    // Convert to JSON with pretty printing
    const jsonContent = JSON.stringify(properties, null, 2);

    // Write file
    await fs.writeFile(outputPath, jsonContent, 'utf-8');

    console.log(`Successfully wrote ${properties.length} enriched properties to ${outputPath}`);

    // Calculate stats
    const totalContacts = properties.reduce((sum, p) => sum + p.contacts.length, 0);
    console.log(`Total contacts: ${totalContacts}`);

    return outputPath;

  } catch (error) {
    console.error('Error writing enriched data:', error);
    throw error;
  }
}

/**
 * Generates a timestamped filename
 * @param prefix - Prefix for the filename
 * @param extension - File extension (default: xlsx)
 * @returns Timestamped filename
 */
export function generateTimestampedFilename(prefix: string = 'output', extension: string = 'xlsx'): string {
  const timestamp = new Date().toISOString()
    .replace(/:/g, '-')
    .replace(/\..+/, '')
    .replace('T', '_');

  return `${prefix}_${timestamp}.${extension}`;
}

/**
 * Writes a summary report of the enrichment process
 * @param properties - Array of enriched property data
 * @param outputDir - Directory to write the report
 */
export async function writeSummaryReport(
  properties: EnrichedPropertyData[],
  outputDir: string
): Promise<void> {
  const totalProperties = properties.length;
  const enrichedProperties = properties.filter(p => p['Contact Email'] && p['Contact Email'] !== '').length;
  const enrichmentRate = totalProperties > 0 ? (enrichedProperties / totalProperties * 100).toFixed(1) : '0';

  const report = `Enrichment Summary Report
========================
Generated: ${new Date().toISOString()}

Total Properties Processed: ${totalProperties}
Properties with Contact Info: ${enrichedProperties}
Enrichment Success Rate: ${enrichmentRate}%

Company Source Breakdown:
${getCompanySourceBreakdown(properties)}

Contact Role Breakdown:
${getContactRoleBreakdown(properties)}
`;

  const reportPath = path.join(outputDir, 'enrichment_report.txt');
  await fs.writeFile(reportPath, report, 'utf-8');
  console.log(`Summary report written to ${reportPath}`);
}

/**
 * Gets breakdown of company sources
 */
function getCompanySourceBreakdown(properties: EnrichedPropertyData[]): string {
  const sources: { [key: string]: number } = {};

  properties.forEach(prop => {
    const company = prop['Contact Company Name'];
    if (company && company !== '') {
      // Extract source from logs or detect from data
      // This is a simplified version
      sources['Identified'] = (sources['Identified'] || 0) + 1;
    }
  });

  return Object.entries(sources)
    .map(([source, count]) => `  ${source}: ${count}`)
    .join('\n') || '  None';
}

/**
 * Gets breakdown of contact roles
 */
function getContactRoleBreakdown(properties: EnrichedPropertyData[]): string {
  const roles: { [key: string]: number } = {};

  properties.forEach(prop => {
    const role = prop['Contact Role'];
    if (role && role !== '') {
      roles[role] = (roles[role] || 0) + 1;
    }
  });

  return Object.entries(roles)
    .map(([role, count]) => `  ${role}: ${count}`)
    .join('\n') || '  None';
}
