import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { normalizeUser } from '../models/user.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HEADERS = ['id', 'email', 'displayName', 'status', 'createdAt', 'updatedAt', 'metadata'];
const parse = (record) => ({ ...record, metadata: record.metadata ? JSON.parse(record.metadata) : {} });
const serialize = (record) => ({ ...record, metadata: JSON.stringify(record.metadata || {}) });
export class UserRepository {
  constructor({ filePath } = {}) { this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/users.csv'), headers: HEADERS }); }
  async create(input) { const entity = normalizeUser(input); if (await this.findById(entity.id) || await this.findByEmail(entity.email)) throw new Error('User id or email already exists.'); const rows = await this.repository.readRecords(); rows.push(serialize(entity)); await this.repository.writeRecords(rows); return entity; }
  async findById(id) { return (await this.list()).find((item) => item.id === id) || null; }
  async findByEmail(email) { return (await this.list()).find((item) => item.email === String(email).trim().toLowerCase()) || null; }
  async list(filters = {}) { return (await this.repository.readRecords()).map((record) => { try { return parse(record); } catch { return { ...record, metadata: {} }; } }).filter((item) => !filters.status || item.status === filters.status); }
  async update(id, changes) { const rows = await this.repository.readRecords(); const index = rows.findIndex((item) => item.id === id); if (index < 0) return null; const updated = normalizeUser({ ...parse(rows[index]), ...changes, id }); rows[index] = serialize(updated); await this.repository.writeRecords(rows); return updated; }
}
