import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { normalizeOrganization } from '../models/organization.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HEADERS = ['id', 'name', 'slug', 'status', 'plan', 'createdAt', 'updatedAt', 'metadata'];
const parse = (record) => ({ ...record, metadata: record.metadata ? JSON.parse(record.metadata) : {} });
const serialize = (record) => ({ ...record, metadata: JSON.stringify(record.metadata || {}) });
export class OrganizationRepository {
  constructor({ filePath } = {}) { this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/organizations.csv'), headers: HEADERS }); }
  async create(input) { const entity = normalizeOrganization(input); const existing = await this.list(); if (existing.some((item) => item.id === entity.id || item.slug === entity.slug)) throw new Error('Organization id or slug already exists.'); const rows = await this.repository.readRecords(); rows.push(serialize(entity)); await this.repository.writeRecords(rows); return entity; }
  async findById(id) { return (await this.list()).find((item) => item.id === id) || null; }
  async findBySlug(slug) { return (await this.list()).find((item) => item.slug === String(slug).trim().toLowerCase()) || null; }
  async list(filters = {}) { return (await this.repository.readRecords()).map((record) => { try { return parse(record); } catch { return { ...record, metadata: {} }; } }).filter((item) => !filters.status || item.status === filters.status); }
  async update(id, changes) { const rows = await this.repository.readRecords(); const index = rows.findIndex((item) => item.id === id); if (index < 0) return null; const current = parse(rows[index]); const updated = normalizeOrganization({ ...current, ...changes, id }); rows[index] = serialize(updated); await this.repository.writeRecords(rows); return updated; }
}
