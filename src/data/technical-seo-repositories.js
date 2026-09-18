import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createTechnicalCrawlRun, createTechnicalPageSnapshot, createTechnicalSeoIssue } from '../models/technical-seo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class TechnicalPageSnapshotRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/technical-page-snapshots.csv'), headers: ['id', 'organizationId', 'projectId', 'projectPageId', 'requestedUrl', 'finalUrl', 'capturedAt', 'fetchProvider', 'statusCode', 'contentType', 'redirectChain', 'pageData', 'technicalSignals', 'metadata', 'createdAt'] });
  }
  async create(input) { return createUnique(this.repository, createTechnicalPageSnapshot(input), serializeJsonFields, parseSnapshot); }
  async findById(id) { return findById(this.repository, id, parseSnapshot); }
  async getLatestForPage(projectPageId, filters = {}) { return (await this.listForPage(projectPageId, filters))[0] || null; }
  async listForPage(projectPageId, filters = {}) { return this.list({ ...filters, projectPageId }); }
  async list(filters = {}) { return list(this.repository, filters, parseSnapshot).then(sortCapturedDesc); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class TechnicalSeoIssueRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/technical-seo-issues.csv'), headers: ['id', 'organizationId', 'projectId', 'projectPageId', 'snapshotId', 'crawlRunId', 'issueCode', 'category', 'severity', 'title', 'description', 'evidence', 'status', 'detectedAt', 'resolvedAt', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const issue = createTechnicalSeoIssue(input);
    const existing = (await this.list({ organizationId: issue.organizationId, projectId: issue.projectId, projectPageId: issue.projectPageId, snapshotId: issue.snapshotId, issueCode: issue.issueCode, status: 'open' }))[0];
    if (existing) return existing;
    return createUnique(this.repository, issue, serializeJsonFields, parseIssue);
  }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async findById(id) { return findById(this.repository, id, parseIssue); }
  async list(filters = {}) { return list(this.repository, filters, parseIssue); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patch = {}) { return patchRecord(this.repository, id, { ...patch, status, updatedAt: new Date().toISOString() }, parseIssue, serializeJsonFields); }
  async resolve(id, patch = {}) { return this.updateStatus(id, 'resolved', { ...patch, resolvedAt: patch.resolvedAt || new Date().toISOString() }); }
}

export class TechnicalCrawlRunRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/technical-crawl-runs.csv'), headers: ['id', 'organizationId', 'projectId', 'status', 'scope', 'startedAt', 'completedAt', 'pagesRequested', 'pagesFetched', 'pagesSucceeded', 'pagesFailed', 'issuesFound', 'createdByUserId', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createTechnicalCrawlRun(input), serializeJsonFields, parseCrawlRun); }
  async findById(id) { return findById(this.repository, id, parseCrawlRun); }
  async list(filters = {}) { return list(this.repository, filters, parseCrawlRun).then((items) => items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))); }
  async updateStatus(id, status, patch = {}) { return patchRecord(this.repository, id, { ...patch, status, updatedAt: new Date().toISOString() }, parseCrawlRun, serializeJsonFields); }
  async updateSummary(id, summary = {}) { return patchRecord(this.repository, id, { ...summary, updatedAt: new Date().toISOString() }, parseCrawlRun, serializeJsonFields); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class ProjectInternalLinkRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/project-internal-links.csv'), headers: ['id', 'organizationId', 'projectId', 'sourcePageId', 'targetUrl', 'targetPageId', 'anchorText', 'discoveredAt', 'createdAt'] });
  }
  async create(input) {
    const now = new Date().toISOString();
    const entity = { id: input.id || `internal-link-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`, organizationId: input.organizationId || '', projectId: input.projectId || '', sourcePageId: input.sourcePageId || '', targetUrl: input.targetUrl || '', targetPageId: input.targetPageId || '', anchorText: input.anchorText || '', discoveredAt: input.discoveredAt || now, createdAt: input.createdAt || now };
    return createUnique(this.repository, entity, serializeJsonFields, (row) => row);
  }
  async list(filters = {}) { return list(this.repository, filters, (row) => row); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

async function createUnique(repository, entity, serialize, parse) {
  const rows = await repository.readRecords();
  if (rows.some((row) => row.id === entity.id)) throw new Error(`Technical SEO record already exists: ${entity.id}`);
  rows.push(serialize(entity));
  await repository.writeRecords(rows);
  return parse(rows.at(-1));
}
async function findById(repository, id, parse) { return (await repository.readRecords()).map(parse).find((item) => item.id === id) || null; }
async function list(repository, filters, parse) {
  return (await repository.readRecords()).map(parse).filter((item) => Object.entries(filters).every(([key, value]) => value == null || value === '' || item[key] === value));
}
async function patchRecord(repository, id, changes, parse, serialize) {
  const rows = await repository.readRecords();
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return null;
  const updated = parse({ ...rows[index], ...changes });
  rows[index] = serialize(updated);
  await repository.writeRecords(rows);
  return updated;
}

const parseJson = (value, fallback) => { try { return typeof value === 'string' && value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const serializeJsonFields = (entity) => Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value ?? {}) : String(value ?? '')]));
const parseSnapshot = (row) => createTechnicalPageSnapshot({ ...row, statusCode: Number(row.statusCode), redirectChain: parseJson(row.redirectChain, []), pageData: parseJson(row.pageData, {}), technicalSignals: parseJson(row.technicalSignals, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseIssue = (row) => createTechnicalSeoIssue({ ...row, evidence: parseJson(row.evidence, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseCrawlRun = (row) => createTechnicalCrawlRun({ ...row, scope: parseJson(row.scope, {}), pagesRequested: Number(row.pagesRequested), pagesFetched: Number(row.pagesFetched), pagesSucceeded: Number(row.pagesSucceeded), pagesFailed: Number(row.pagesFailed), issuesFound: Number(row.issuesFound), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
function sortCapturedDesc(items) { return items.sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt)); }
