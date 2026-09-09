import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AUDIT_HEADERS = [
  'id',
  'organizationId',
  'projectId',
  'actorUserId',
  'actorRole',
  'action',
  'category',
  'targetType',
  'targetId',
  'outcome',
  'requestId',
  'workflowId',
  'runId',
  'timestamp',
  'summary',
  'metadata',
  'createdAt'
];

export class AuditEventRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({
      filePath: filePath || path.join(__dirname, '../../data/audit-events.csv'),
      headers: AUDIT_HEADERS
    });
  }

  async append(event) {
    const existing = await this.findById(event.id);
    if (existing) throw new Error(`Audit event already exists: ${event.id}`);
    const records = await this.repository.readRecords();
    records.push(this.serialize(event));
    await this.repository.writeRecords(records);
    return this.parse(records[records.length - 1]);
  }

  async findById(id) {
    const events = await this.list();
    return events.find((event) => event.id === id) || null;
  }

  async list(filters = {}) {
    const records = await this.repository.readRecords();
    return records.map((record) => this.parse(record)).filter((event) => matchesFilters(event, filters)).sort(compareChronological);
  }

  async count(filters = {}) {
    return (await this.list(filters)).length;
  }

  serialize(event) {
    return {
      ...event,
      metadata: JSON.stringify(event.metadata || {})
    };
  }

  parse(record) {
    return {
      ...record,
      metadata: parseJsonObject(record.metadata)
    };
  }
}

export function matchesFilters(event, filters = {}) {
  const exactFields = ['organizationId', 'projectId', 'actorUserId', 'category', 'action', 'outcome', 'targetType', 'targetId', 'requestId', 'workflowId', 'runId'];
  for (const field of exactFields) {
    if (filters[field] && event[field] !== filters[field]) return false;
  }
  if (filters.dateFrom && new Date(event.timestamp) < new Date(filters.dateFrom)) return false;
  if (filters.dateTo && new Date(event.timestamp) > new Date(filters.dateTo)) return false;
  return true;
}

export function compareChronological(left, right) {
  return new Date(left.timestamp) - new Date(right.timestamp) || left.id.localeCompare(right.id);
}

function parseJsonObject(value) {
  if (typeof value !== 'string' || value.trim() === '') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
