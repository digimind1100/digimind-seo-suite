import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProspectService } from '../services/prospect-service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_SEED_FILE = path.join(__dirname, '../../data/seed-prospects.csv');

function parseCsv(content) {
  const lines = content
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);

  if (lines.length === 0) {
    return [];
  }

  const headers = lines[0].split(',').map((header) => header.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(',').map((value) => value.trim());
    return headers.reduce((record, header, index) => {
      record[header] = values[index] ?? '';
      return record;
    }, {});
  });
}

function toProspect(row) {
  return {
    websiteUrl: row.websiteUrl || '',
    category: row.category || 'general',
    source: row.source || 'seed-import',
    contactEmail: row.contactEmail || '',
    contactPage: row.contactPage || '',
    targetPage: row.targetPage || '',
    anchorText: row.anchorText || '',
    priority: row.priority || 'medium',
    notes: row.notes || ''
  };
}

export class SeedImporter {
  constructor({ prospectService, filePath = DEFAULT_SEED_FILE } = {}) {
    this.prospectService = prospectService || new ProspectService();
    this.filePath = filePath;
  }

  async importFromFile(filePath = this.filePath) {
    const content = await readFile(filePath, 'utf8');
    const rows = parseCsv(content);
    const summary = {
      totalRows: rows.length,
      imported: 0,
      skippedDuplicates: 0,
      failedValidations: 0,
      errors: []
    };

    for (const row of rows) {
      try {
        const prospect = toProspect(row);
        const result = await this.prospectService.createProspect(prospect);

        if (result.success) {
          summary.imported += 1;
        }
      } catch (error) {
        if (error.message.includes('Duplicate normalized domain')) {
          summary.skippedDuplicates += 1;
        } else {
          summary.failedValidations += 1;
        }

        summary.errors.push({ row, error: error.message });
      }
    }

    return summary;
  }
}
