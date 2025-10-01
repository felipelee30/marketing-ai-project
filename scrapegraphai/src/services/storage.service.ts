import { writeFile, mkdir } from 'fs/promises';
import { join, dirname } from 'path';
import { existsSync } from 'fs';
import { ScrapedData } from '../types';
import { logger } from '../utils/logger';

export class StorageService {
  private outputDir: string;
  private format: 'json' | 'csv' | 'md';

  constructor(outputDir: string = './output', format: 'json' | 'csv' | 'md' = 'json') {
    this.outputDir = outputDir;
    this.format = format;
  }

  async ensureOutputDir(): Promise<void> {
    if (!existsSync(this.outputDir)) {
      await mkdir(this.outputDir, { recursive: true });
      logger.info(`Created output directory: ${this.outputDir}`);
    }
  }

  private generateFilename(data: ScrapedData): string {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);

    // Extract domain from URL
    let domain = 'unknown';
    try {
      const url = new URL(data.url);
      domain = url.hostname.replace('www.', '').split('.')[0];
    } catch (e) {
      // Use fallback if URL parsing fails
    }

    // Create slug from query (if available in metadata)
    let querySlug = '';
    if (data.metadata?.query) {
      querySlug = data.metadata.query
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 40); // Limit length
      querySlug = `_${querySlug}`;
    }

    return `${domain}_${timestamp}${querySlug}.${this.format}`;
  }

  async save(data: ScrapedData): Promise<string> {
    await this.ensureOutputDir();

    const filename = this.generateFilename(data);
    const filepath = join(this.outputDir, filename);

    let content: string;

    switch (this.format) {
      case 'json':
        content = JSON.stringify(data, null, 2);
        break;

      case 'md':
        content = this.toMarkdown(data);
        break;

      case 'csv':
        content = this.toCSV(data);
        break;

      default:
        content = JSON.stringify(data, null, 2);
    }

    await writeFile(filepath, content, 'utf-8');
    logger.info(`Saved scraped data to: ${filepath}`);

    return filepath;
  }

  private toMarkdown(data: ScrapedData): string {
    let md = `# ${data.title || 'Scraped Data'}\n\n`;
    md += `**URL:** ${data.url}\n`;
    md += `**Timestamp:** ${data.timestamp}\n\n`;

    if (data.metadata) {
      md += `## Metadata\n\n`;
      Object.entries(data.metadata).forEach(([key, value]) => {
        md += `- **${key}:** ${value}\n`;
      });
      md += `\n`;
    }

    // If we have real estate developments, format them nicely
    if (data.developments && data.developments.length > 0) {
      md += `## Real Estate Developments\n\n`;
      md += `Found ${data.developments.length} development(s)\n\n`;

      data.developments.forEach((dev, index) => {
        md += `### ${index + 1}. ${dev.projectName}\n\n`;
        if (dev.developer) md += `**Developer:** ${dev.developer}\n`;
        md += `**Status:** ${dev.status}\n`;
        if (dev.location) md += `**Location:** ${dev.location}\n`;
        if (dev.propertyTypes.length > 0) md += `**Property Types:** ${dev.propertyTypes.join(', ')}\n`;
        if (dev.description) md += `\n${dev.description}\n`;

        if (dev.contacts.length > 0) {
          md += `\n**Contact Information:**\n`;
          dev.contacts.forEach(contact => {
            md += `- ${contact.type}: ${contact.value}\n`;
          });
        }

        if (dev.sourceUrl) md += `\n**Source:** ${dev.sourceUrl}\n`;
        md += `\n---\n\n`;
      });
    } else {
      md += `## Content\n\n`;
      md += `\`\`\`json\n${JSON.stringify(data.content, null, 2)}\n\`\`\`\n`;
    }

    return md;
  }

  private toCSV(data: ScrapedData): string {
    const rows: string[][] = [];

    // If we have real estate developments, create a structured CSV
    if (data.developments && data.developments.length > 0) {
      // Header for real estate data
      rows.push([
        'Project Name',
        'Developer',
        'Status',
        'Property Types',
        'Location',
        'Description',
        'Contact Types',
        'Contact Values',
        'Source URL',
        'Scraped At'
      ]);

      // Data rows
      data.developments.forEach(dev => {
        const contactTypes = dev.contacts.map(c => c.type).join('; ');
        const contactValues = dev.contacts.map(c => c.value).join('; ');

        rows.push([
          dev.projectName,
          dev.developer || '',
          dev.status,
          dev.propertyTypes.join(', '),
          dev.location || '',
          dev.description || '',
          contactTypes,
          contactValues,
          dev.sourceUrl || '',
          data.timestamp.toString()
        ]);
      });
    } else {
      // Fallback to generic format
      rows.push(['URL', 'Title', 'Timestamp', 'Query', 'Content']);
      rows.push([
        data.url,
        data.title || '',
        data.timestamp.toString(),
        data.metadata?.query || '',
        JSON.stringify(data.content)
      ]);
    }

    // Convert to CSV format with proper escaping
    return rows.map(row =>
      row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')
    ).join('\n');
  }
}
