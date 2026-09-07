import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROSPECT_HEADERS = [
  'id',
  'domain',
  'websiteUrl',
  'category',
  'source',
  'contactEmail',
  'contactPage',
  'targetPage',
  'anchorText',
  'priority',
  'status',
  'notes',
  'createdAt',
  'updatedAt',
  'organizationId',
  'projectId'
];

const ALLOWED_STATUSES = [
  'new',
  'shortlisted',
  'contacted',
  'replied',
  'approved',
  'live',
  'rejected',
  'ignored'
];

export class ProspectRepository {
  constructor({ filePath } = {}) {
    const storageFilePath = filePath || path.join(__dirname, '../../data/prospects.csv');
    this.repository = new CsvRepository({
      filePath: storageFilePath,
      headers: PROSPECT_HEADERS
    });
  }

  async createProspect(prospect) {
    const normalized = this.normalizeProspect(prospect);
    const existing = await this.findByDomain(normalized.domain);

    if (existing) {
      throw new Error(`Prospect domain already exists: ${normalized.domain}`);
    }

    const records = await this.repository.readRecords();
    records.push(normalized);
    await this.repository.writeRecords(records);
    return normalized;
  }

  async create(prospect) {
    return this.createProspect(prospect);
  }

  async listProspects(filters = {}) {
    const records = await this.repository.readRecords();
    return records.filter((record) => {
      if (filters.organizationId && record.organizationId !== filters.organizationId) return false;
      if (filters.projectId && record.projectId !== filters.projectId) return false;
      if (filters.status && record.status !== filters.status) return false;
      return true;
    });
  }

  async list(filters = {}) {
    return this.listProspects(filters);
  }

  async findByDomain(domain) {
    const records = await this.repository.readRecords();
    return records.find((record) => record.domain === domain) || null;
  }

  async updateProspectStatus(domain, status) {
    if (!ALLOWED_STATUSES.includes(status)) {
      throw new Error(`Invalid status: ${status}`);
    }

    const records = await this.repository.readRecords();
    const target = records.find((record) => record.domain === domain);

    if (!target) {
      throw new Error(`Prospect not found: ${domain}`);
    }

    target.status = status;
    target.updatedAt = new Date().toISOString();
    await this.repository.writeRecords(records);
    return target;
  }

  normalizeProspect(prospect) {
    const now = new Date().toISOString();
    const domain = prospect.domain?.trim().toLowerCase();

    if (!domain) {
      throw new Error('Prospect domain is required.');
    }

    return {
      id: prospect.id || `prospect-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      domain,
      websiteUrl: prospect.websiteUrl || `https://${domain}`,
      category: prospect.category || 'general',
      source: prospect.source || 'manual',
      contactEmail: prospect.contactEmail || '',
      contactPage: prospect.contactPage || '',
      targetPage: prospect.targetPage || '',
      anchorText: prospect.anchorText || '',
      priority: prospect.priority || 'medium',
      status: prospect.status || 'new',
      notes: prospect.notes || '',
      createdAt: prospect.createdAt || now,
      updatedAt: prospect.updatedAt || now
      ,organizationId: prospect.organizationId || ''
      ,projectId: prospect.projectId || ''
    };
  }
}
