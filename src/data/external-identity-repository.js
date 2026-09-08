import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { normalizeExternalIdentity } from '../models/external-identity.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const HEADERS = ['id', 'userId', 'provider', 'providerUserId', 'createdAt', 'updatedAt', 'metadata'];

function parse(record) {
  return {
    ...record,
    metadata: record.metadata ? JSON.parse(record.metadata) : {}
  };
}

function serialize(record) {
  return {
    ...record,
    metadata: JSON.stringify(record.metadata || {})
  };
}

export class ExternalIdentityRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({
      filePath: filePath || path.join(__dirname, '../../data/external-identities.csv'),
      headers: HEADERS
    });
  }

  async create(input) {
    const entity = normalizeExternalIdentity(input);
    const existing = await this.findByProviderUserId(entity.provider, entity.providerUserId);
    if (existing) {
      throw new Error(`External identity already exists for provider ${entity.provider}.`);
    }

    const rows = await this.repository.readRecords();
    rows.push(serialize(entity));
    await this.repository.writeRecords(rows);
    return entity;
  }

  async findById(id) {
    return (await this.list()).find((identity) => identity.id === id) || null;
  }

  async findByProviderUserId(provider, providerUserId) {
    const normalizedProvider = String(provider || '').trim().toLowerCase();
    const normalizedProviderUserId = String(providerUserId || '').trim();
    return (await this.list()).find((identity) => identity.provider === normalizedProvider && identity.providerUserId === normalizedProviderUserId) || null;
  }

  async findByUserId(userId) {
    return this.list({ userId });
  }

  async list(filters = {}) {
    return (await this.repository.readRecords())
      .map((record) => {
        try {
          return parse(record);
        } catch {
          return { ...record, metadata: {} };
        }
      })
      .filter((identity) => {
        if (filters.userId && identity.userId !== filters.userId) return false;
        if (filters.provider && identity.provider !== String(filters.provider).trim().toLowerCase()) return false;
        if (filters.providerUserId && identity.providerUserId !== filters.providerUserId) return false;
        return true;
      });
  }
}
