import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createDomainEvent, validateDomainEvent } from '../models/domain-event.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HEADERS = ['id', 'organizationId', 'projectId', 'eventType', 'category', 'sourceType', 'sourceId', 'actorUserId', 'workflowId', 'runId', 'taskId', 'occurredAt', 'payload', 'metadata', 'createdAt'];

export class DomainEventRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/domain-events.csv'), headers: HEADERS });
  }

  async append(event) {
    const normalized = createDomainEvent(event, { now: event.createdAt || new Date().toISOString() });
    validateDomainEvent(normalized);
    const rows = await this.repository.readRecords();
    if (rows.some((row) => row.id === normalized.id)) throw new Error(`Domain event already exists: ${normalized.id}`);
    rows.push(this.serialize(normalized));
    await this.repository.writeRecords(rows);
    return this.parse(rows[rows.length - 1]);
  }

  async findById(id) {
    return (await this.list()).find((event) => event.id === id) || null;
  }

  async list(filters = {}) {
    const events = (await this.repository.readRecords()).map((row) => this.parse(row));
    return events.filter((event) => matchesEventFilters(event, filters)).sort((a, b) => new Date(a.occurredAt) - new Date(b.occurredAt) || a.id.localeCompare(b.id));
  }

  async count(filters = {}) {
    return (await this.list(filters)).length;
  }

  serialize(event) {
    return { ...event, payload: JSON.stringify(event.payload || {}), metadata: JSON.stringify(event.metadata || {}) };
  }

  parse(row) {
    return createDomainEvent({ ...row, payload: parseJson(row.payload, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
  }
}

export function matchesEventFilters(event, filters = {}) {
  for (const field of ['id', 'organizationId', 'projectId', 'eventType', 'category', 'sourceType', 'sourceId', 'actorUserId', 'workflowId', 'runId', 'taskId']) {
    if (filters[field] && event[field] !== filters[field]) return false;
  }
  if (filters.dateFrom && new Date(event.occurredAt) < new Date(filters.dateFrom)) return false;
  if (filters.dateTo && new Date(event.occurredAt) > new Date(filters.dateTo)) return false;
  return true;
}

function parseJson(value, fallback) {
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}
