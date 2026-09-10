import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createReportSnapshot, validateReportSnapshot } from '../models/report-snapshot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HEADERS = ['id', 'organizationId', 'projectId', 'reportType', 'periodStart', 'periodEnd', 'generatedAt', 'generatedByUserId', 'data', 'metadata', 'createdAt'];

export class ReportSnapshotRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/report-snapshots.csv'), headers: HEADERS });
  }

  async create(input) {
    const snapshot = createReportSnapshot(input, { now: input.createdAt || new Date().toISOString() });
    validateReportSnapshot(snapshot);
    const rows = await this.repository.readRecords();
    if (rows.some((row) => row.id === snapshot.id)) throw new Error(`Report snapshot already exists: ${snapshot.id}`);
    rows.push(this.serialize(snapshot));
    await this.repository.writeRecords(rows);
    return this.parse(rows[rows.length - 1]);
  }

  async findById(id) {
    return (await this.list()).find((snapshot) => snapshot.id === id) || null;
  }

  async list(filters = {}) {
    return (await this.repository.readRecords()).map((row) => this.parse(row)).filter((snapshot) => matches(snapshot, filters)).sort((a, b) => new Date(b.generatedAt) - new Date(a.generatedAt) || b.id.localeCompare(a.id));
  }

  async count(filters = {}) {
    return (await this.list(filters)).length;
  }

  serialize(snapshot) {
    return { ...snapshot, data: JSON.stringify(snapshot.data || {}), metadata: JSON.stringify(snapshot.metadata || {}) };
  }

  parse(row) {
    return createReportSnapshot({ ...row, data: parseJson(row.data, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
  }
}

function matches(snapshot, filters = {}) {
  for (const field of ['organizationId', 'projectId', 'reportType', 'generatedByUserId']) {
    if (filters[field] && snapshot[field] !== filters[field]) return false;
  }
  if (filters.dateFrom && new Date(snapshot.generatedAt) < new Date(filters.dateFrom)) return false;
  if (filters.dateTo && new Date(snapshot.generatedAt) > new Date(filters.dateTo)) return false;
  return true;
}

function parseJson(value, fallback) {
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}
