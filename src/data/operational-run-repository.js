import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createOperationalRun } from '../models/operational-run.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const HEADERS = ['id', 'projectId', 'workflowId', 'runType', 'status', 'currentStage', 'startedAt', 'completedAt', 'durationMs', 'stages', 'warnings', 'errors', 'timeline', 'metrics', 'metadata', 'createdAt', 'updatedAt', 'organizationId'];
const JSON_FIELDS = ['stages', 'warnings', 'errors', 'timeline', 'metrics', 'metadata'];

export class OperationalRunRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/operational-runs.csv'), headers: HEADERS });
  }

  async create(run) {
    const normalized = createOperationalRun(run);
    const records = await this.repository.readRecords();
    if (records.some((record) => record.id === normalized.id)) throw new Error(`Operational run already exists: ${normalized.id}`);
    records.push(this.serialize(normalized));
    await this.repository.writeRecords(records);
    return normalized;
  }

  async findById(id) {
    const records = await this.repository.readRecords();
    const record = records.find((candidate) => candidate.id === id);
    return record ? this.parse(record) : null;
  }

  async list(filters = {}) {
    const records = await this.repository.readRecords();
    return records.map((record) => this.parse(record)).filter((run) => Object.entries(filters).every(([key, value]) => value == null || value === '' || run[key] === value));
  }

  async update(id, changes) {
    const records = await this.repository.readRecords();
    const index = records.findIndex((record) => record.id === id);
    if (index < 0) return null;
    const updated = { ...this.parse(records[index]), ...changes, id, updatedAt: new Date().toISOString() };
    records[index] = this.serialize(updated);
    await this.repository.writeRecords(records);
    return updated;
  }

  async findLatestByProject(projectId) {
    const runs = await this.list({ projectId });
    return runs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null;
  }

  serialize(run) {
    return Object.fromEntries(Object.entries(run).map(([key, value]) => [key, JSON_FIELDS.includes(key) ? JSON.stringify(value ?? (Array.isArray(value) ? [] : {})) : value]));
  }

  parse(record) {
    return Object.fromEntries(Object.entries(record).map(([key, value]) => {
      if (!JSON_FIELDS.includes(key)) return [key, value];
      try { return [key, JSON.parse(value || (key === 'metrics' || key === 'metadata' ? '{}' : '[]'))]; } catch { return [key, key === 'metrics' || key === 'metadata' ? {} : []]; }
    }));
  }
}
