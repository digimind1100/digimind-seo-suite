import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import {
  createKeywordMetricsSnapshot,
  createProjectPage,
  createSearchMarket,
  createSeoCompetitor,
  createSeoKeyword,
  createSerpSnapshot,
  normalizeDomain,
  normalizeKeyword,
  normalizeUrl
} from '../models/seo-intelligence.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class SearchMarketRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/search-markets.csv'), headers: ['id', 'organizationId', 'projectId', 'countryCode', 'locationCode', 'languageCode', 'searchEngine', 'device', 'isPrimary', 'status', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createSearchMarket(input), ['id'], null, serializeMarket, parseMarket); }
  async findById(id) { return findById(this.repository, id, parseMarket); }
  async list(filters = {}) { return list(this.repository, filters, parseMarket); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status) { return patch(this.repository, id, { status, updatedAt: new Date().toISOString() }, parseMarket, serializeMarket); }
}

export class SeoKeywordRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/seo-keywords.csv'), headers: ['id', 'organizationId', 'projectId', 'keyword', 'normalizedKeyword', 'marketId', 'intent', 'status', 'priority', 'targetPageId', 'source', 'tags', 'notes', 'createdAt', 'updatedAt', 'metadata'] });
  }
  async create(input) {
    const keyword = createSeoKeyword({ ...input, normalizedKeyword: input.normalizedKeyword || normalizeKeyword(input.keyword) });
    return createUnique(this.repository, keyword, ['id'], (existing) => existing.organizationId === keyword.organizationId && existing.projectId === keyword.projectId && existing.marketId === keyword.marketId && existing.normalizedKeyword === keyword.normalizedKeyword, serializeKeyword, parseKeyword);
  }
  async findById(id) { return findById(this.repository, id, parseKeyword); }
  async findByNormalizedKeyword({ organizationId, projectId, marketId, normalizedKeyword }) {
    return (await this.list({ organizationId, projectId, marketId })).find((item) => item.normalizedKeyword === normalizedKeyword) || null;
  }
  async list(filters = {}) { return list(this.repository, filters, parseKeyword); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status) { return patch(this.repository, id, { status, updatedAt: new Date().toISOString() }, parseKeyword, serializeKeyword); }
  async updateTargetPage(id, targetPageId) { return patch(this.repository, id, { targetPageId, updatedAt: new Date().toISOString() }, parseKeyword, serializeKeyword); }
  async updatePriority(id, priority) { return patch(this.repository, id, { priority, updatedAt: new Date().toISOString() }, parseKeyword, serializeKeyword); }
}

export class ProjectPageRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/project-pages.csv'), headers: ['id', 'organizationId', 'projectId', 'url', 'normalizedUrl', 'path', 'pageType', 'status', 'canonicalUrl', 'title', 'primaryKeywordId', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const page = createProjectPage({ ...input, normalizedUrl: input.normalizedUrl || normalizeUrl(input.url) });
    return createUnique(this.repository, page, ['id'], (existing) => existing.organizationId === page.organizationId && existing.projectId === page.projectId && existing.normalizedUrl === page.normalizedUrl, serializePage, parsePage);
  }
  async findById(id) { return findById(this.repository, id, parsePage); }
  async findByUrl({ organizationId, projectId, url }) { return (await this.list({ organizationId, projectId })).find((item) => item.normalizedUrl === normalizeUrl(url)) || null; }
  async list(filters = {}) { return list(this.repository, filters, parsePage); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status) { return patch(this.repository, id, { status, updatedAt: new Date().toISOString() }, parsePage, serializePage); }
  async updatePrimaryKeyword(id, primaryKeywordId) { return patch(this.repository, id, { primaryKeywordId, updatedAt: new Date().toISOString() }, parsePage, serializePage); }
}

export class SeoCompetitorRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/seo-competitors.csv'), headers: ['id', 'organizationId', 'projectId', 'domain', 'normalizedDomain', 'websiteUrl', 'competitorType', 'status', 'source', 'priority', 'notes', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const competitor = createSeoCompetitor({ ...input, normalizedDomain: input.normalizedDomain || normalizeDomain(input.domain || input.websiteUrl) });
    return createUnique(this.repository, competitor, ['id'], (existing) => existing.organizationId === competitor.organizationId && existing.projectId === competitor.projectId && existing.normalizedDomain === competitor.normalizedDomain, serializeCompetitor, parseCompetitor);
  }
  async findById(id) { return findById(this.repository, id, parseCompetitor); }
  async findByDomain({ organizationId, projectId, domain }) { return (await this.list({ organizationId, projectId })).find((item) => item.normalizedDomain === normalizeDomain(domain)) || null; }
  async list(filters = {}) { return list(this.repository, filters, parseCompetitor); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status) { return patch(this.repository, id, { status, updatedAt: new Date().toISOString() }, parseCompetitor, serializeCompetitor); }
  async updatePriority(id, priority) { return patch(this.repository, id, { priority, updatedAt: new Date().toISOString() }, parseCompetitor, serializeCompetitor); }
}

export class SerpSnapshotRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/serp-snapshots.csv'), headers: ['id', 'organizationId', 'projectId', 'keywordId', 'marketId', 'query', 'capturedAt', 'provider', 'searchEngine', 'device', 'location', 'results', 'projectPosition', 'metadata', 'createdAt'] });
  }
  async create(input) { return createUnique(this.repository, createSerpSnapshot(input), ['id'], null, serializeSerp, parseSerp); }
  async findById(id) { return findById(this.repository, id, parseSerp); }
  async getLatestForKeyword(keywordId) { return (await this.listForKeyword(keywordId)).sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt))[0] || null; }
  async listForKeyword(keywordId, filters = {}) { return this.list({ ...filters, keywordId }); }
  async list(filters = {}) { return list(this.repository, filters, parseSerp).then((items) => items.sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt))); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class KeywordMetricsRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/keyword-metrics-snapshots.csv'), headers: ['id', 'organizationId', 'projectId', 'keywordId', 'marketId', 'capturedAt', 'searchVolume', 'competition', 'competitionIndex', 'cpc', 'keywordDifficulty', 'provider', 'metadata', 'createdAt'] });
  }
  async create(input) { return createUnique(this.repository, createKeywordMetricsSnapshot(input), ['id'], null, serializeMetrics, parseMetrics); }
  async findById(id) { return findById(this.repository, id, parseMetrics); }
  async getLatestForKeyword(keywordId) { return (await this.listForKeyword(keywordId)).sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt))[0] || null; }
  async listForKeyword(keywordId, filters = {}) { return this.list({ ...filters, keywordId }); }
  async list(filters = {}) { return list(this.repository, filters, parseMetrics).then((items) => items.sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt))); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

async function createUnique(repository, entity, idFields = ['id'], duplicatePredicate = null, serialize = serializeJsonFields, parse = (row) => row) {
  const rows = await repository.readRecords();
  if (rows.some((row) => idFields.every((field) => row[field] === entity[field]))) throw new Error(`SEO intelligence record already exists: ${entity.id}`);
  if (duplicatePredicate && rows.map(parse).some(duplicatePredicate)) throw new Error('Duplicate SEO intelligence record.');
  rows.push(serialize(entity));
  await repository.writeRecords(rows);
  return parse(rows[rows.length - 1]);
}

async function findById(repository, id, parse) {
  return (await repository.readRecords()).map(parse).find((item) => item.id === id) || null;
}

async function list(repository, filters, parse) {
  return (await repository.readRecords()).map(parse).filter((item) => Object.entries(filters).every(([key, value]) => value == null || value === '' || item[key] === value));
}

async function patch(repository, id, changes, parse, serialize) {
  const rows = await repository.readRecords();
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return null;
  const updated = parse({ ...rows[index], ...changes });
  rows[index] = serialize(updated);
  await repository.writeRecords(rows);
  return updated;
}

const parseJson = (value, fallback) => { try { return typeof value === 'string' && value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const nullableNumber = (value) => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; };
const serializeJsonFields = (entity) => Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value ?? {}) : String(value ?? '')]));
const parseMarket = (row) => createSearchMarket({ ...row, isPrimary: row.isPrimary === true || row.isPrimary === 'true', metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const serializeMarket = serializeJsonFields;
const parseKeyword = (row) => createSeoKeyword({ ...row, tags: parseJson(row.tags, []), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const serializeKeyword = serializeJsonFields;
const parsePage = (row) => createProjectPage({ ...row, metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const serializePage = serializeJsonFields;
const parseCompetitor = (row) => createSeoCompetitor({ ...row, metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const serializeCompetitor = serializeJsonFields;
const parseSerp = (row) => createSerpSnapshot({ ...row, results: parseJson(row.results, []), projectPosition: nullableNumber(row.projectPosition), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const serializeSerp = serializeJsonFields;
const parseMetrics = (row) => createKeywordMetricsSnapshot({ ...row, searchVolume: nullableNumber(row.searchVolume), competition: nullableNumber(row.competition), competitionIndex: nullableNumber(row.competitionIndex), cpc: nullableNumber(row.cpc), keywordDifficulty: nullableNumber(row.keywordDifficulty), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const serializeMetrics = serializeJsonFields;
