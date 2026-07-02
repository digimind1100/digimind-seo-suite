import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class CsvRepository {
  constructor({ filePath, headers }) {
    this.filePath = filePath;
    this.headers = headers;
    this.storageDir = path.dirname(filePath);
  }

  async ensureFile() {
    await mkdir(this.storageDir, { recursive: true });

    try {
      await readFile(this.filePath, 'utf8');
    } catch {
      await writeFile(this.filePath, `${this.headers.join(',')}\n`, 'utf8');
    }
  }

  async readRecords() {
    await this.ensureFile();

    const content = await readFile(this.filePath, 'utf8');

    if (!content.trim()) {
      return [];
    }

    return content
      .trim()
      .split('\n')
      .slice(1)
      .filter(Boolean)
      .map((line) => this.parseLine(line));
  }

  async writeRecords(records) {
    await this.ensureFile();
    const rows = records.map((record) => this.serializeRecord(record));
    const content = [this.headers.join(','), ...rows].join('\n');
    await writeFile(this.filePath, `${content}\n`, 'utf8');
  }

  parseLine(line) {
    const values = [];
    let current = '';
    let inQuotes = false;

    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];

      if (char === '"') {
        if (inQuotes && line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        values.push(current);
        current = '';
      } else {
        current += char;
      }
    }

    values.push(current);

    const record = {};

    this.headers.forEach((header, index) => {
      record[header] = values[index] ?? '';
    });

    return record;
  }

  serializeRecord(record) {
    return this.headers.map((header) => this.escapeCell(record[header] ?? '')).join(',');
  }

  escapeCell(value) {
    if (typeof value !== 'string') {
      return '';
    }

    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }

    return value;
  }
}
