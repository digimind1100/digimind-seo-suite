import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { normalizeMembership } from '../models/organization-membership.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HEADERS = ['id', 'organizationId', 'userId', 'role', 'status', 'invitedBy', 'createdAt', 'updatedAt', 'metadata'];
const parse = (record) => ({ ...record, metadata: record.metadata ? JSON.parse(record.metadata) : {} });
const serialize = (record) => ({ ...record, metadata: JSON.stringify(record.metadata || {}) });
export class OrganizationMembershipRepository {
  constructor({ filePath } = {}) { this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/organization-memberships.csv'), headers: HEADERS }); }
  async create(input) { const entity = normalizeMembership(input); const existing = await this.list({ organizationId: entity.organizationId, userId: entity.userId }); if (existing.some((item) => item.status !== 'removed')) throw new Error('Membership already exists for organization and user.'); const rows = await this.repository.readRecords(); rows.push(serialize(entity)); await this.repository.writeRecords(rows); return entity; }
  async findById(id) { return (await this.list()).find((item) => item.id === id) || null; }
  async findByOrganizationAndUser(organizationId, userId) { return (await this.list({ organizationId, userId })).find((item) => item.status !== 'removed') || null; }
  async list(filters = {}) { return (await this.repository.readRecords()).map((record) => { try { return parse(record); } catch { return { ...record, metadata: {} }; } }).filter((item) => (!filters.organizationId || item.organizationId === filters.organizationId) && (!filters.userId || item.userId === filters.userId) && (!filters.status || item.status === filters.status) && (!filters.role || item.role === filters.role)); }
  async update(id, changes) { const rows = await this.repository.readRecords(); const index = rows.findIndex((item) => item.id === id); if (index < 0) return null; const updated = normalizeMembership({ ...parse(rows[index]), ...changes, id }); rows[index] = serialize(updated); await this.repository.writeRecords(rows); return updated; }
}
