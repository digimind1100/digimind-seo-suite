import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createDiscoveredUrl, createRobotsSnapshot, createSiteCrawlRun, createSiteDiscoveryRun, createSitemapSource } from '../models/site-intelligence.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class SiteDiscoveryRunRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/site-discovery-runs.csv'), headers: ['id', 'organizationId', 'projectId', 'status', 'startedAt', 'completedAt', 'sourceTypes', 'limits', 'discoveredCount', 'acceptedCount', 'rejectedCount', 'coverageStatus', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createSiteDiscoveryRun(input), serializeJsonFields, parseDiscoveryRun); }
  async findById(id) { return findById(this.repository, id, parseDiscoveryRun); }
  async list(filters = {}) { return list(this.repository, filters, parseDiscoveryRun).then(sortCreatedDesc); }
  async update(id, patch = {}) { return patchRecord(this.repository, id, { ...patch, updatedAt: patch.updatedAt || new Date().toISOString() }, parseDiscoveryRun, serializeJsonFields); }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class DiscoveredUrlRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/discovered-urls.csv'), headers: ['id', 'organizationId', 'projectId', 'normalizedUrl', 'originalUrl', 'host', 'path', 'discoverySources', 'firstDiscoveredAt', 'lastDiscoveredAt', 'minimumDepth', 'scopeStatus', 'projectPageId', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const entity = createDiscoveredUrl(input);
    const existing = await this.findByNormalizedUrl({ organizationId: entity.organizationId, projectId: entity.projectId, normalizedUrl: entity.normalizedUrl });
    if (existing) return this.enrich(existing.id, entity);
    return createUnique(this.repository, entity, serializeJsonFields, parseDiscoveredUrl);
  }
  async enrich(id, input = {}) {
    const current = await this.findById(id);
    if (!current) return null;
    const nextSources = mergeSources(current.discoverySources, input.discoverySources);
    const metadata = { ...current.metadata, ...(input.metadata || {}) };
    if (input.metadata?.sitemapUrl) {
      metadata.sitemapUrls = [...new Set([...(current.metadata?.sitemapUrls || []), input.metadata.sitemapUrl])];
    }
    return patchRecord(this.repository, id, {
      discoverySources: nextSources,
      lastDiscoveredAt: input.lastDiscoveredAt || new Date().toISOString(),
      minimumDepth: Math.min(Number(current.minimumDepth ?? 0), Number(input.minimumDepth ?? current.minimumDepth ?? 0)),
      scopeStatus: input.scopeStatus || current.scopeStatus,
      projectPageId: input.projectPageId || current.projectPageId,
      metadata,
      updatedAt: new Date().toISOString()
    }, parseDiscoveredUrl, serializeJsonFields);
  }
  async findById(id) { return findById(this.repository, id, parseDiscoveredUrl); }
  async findByNormalizedUrl({ organizationId, projectId, normalizedUrl }) { return (await this.list({ organizationId, projectId, normalizedUrl }))[0] || null; }
  async list(filters = {}) { return list(this.repository, filters, parseDiscoveredUrl).then(sortCreatedAsc); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class SitemapSourceRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/sitemap-sources.csv'), headers: ['id', 'organizationId', 'projectId', 'url', 'type', 'status', 'parentSitemapId', 'discoveredFrom', 'lastFetchedAt', 'lastProcessedAt', 'contentHash', 'urlCount', 'childSitemapCount', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const entity = createSitemapSource(input);
    const existing = await this.findByUrl({ organizationId: entity.organizationId, projectId: entity.projectId, url: entity.url });
    if (existing) return this.update(existing.id, { ...entity, createdAt: existing.createdAt });
    return createUnique(this.repository, entity, serializeJsonFields, parseSitemapSource);
  }
  async findById(id) { return findById(this.repository, id, parseSitemapSource); }
  async findByUrl({ organizationId, projectId, url }) { return (await this.list({ organizationId, projectId, url }))[0] || null; }
  async list(filters = {}) { return list(this.repository, filters, parseSitemapSource).then(sortCreatedAsc); }
  async update(id, patch = {}) { return patchRecord(this.repository, id, { ...patch, updatedAt: patch.updatedAt || new Date().toISOString() }, parseSitemapSource, serializeJsonFields); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class RobotsSnapshotRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/robots-snapshots.csv'), headers: ['id', 'organizationId', 'projectId', 'url', 'fetchedAt', 'statusCode', 'fetchStatus', 'contentHash', 'declaredSitemaps', 'parserStatus', 'metadata', 'createdAt'] });
  }
  async create(input) { return createUnique(this.repository, createRobotsSnapshot(input), serializeJsonFields, parseRobotsSnapshot); }
  async findById(id) { return findById(this.repository, id, parseRobotsSnapshot); }
  async list(filters = {}) { return list(this.repository, filters, parseRobotsSnapshot).then((items) => items.sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt))); }
  async latest(filters = {}) { return (await this.list(filters))[0] || null; }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class SiteCrawlRunRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/site-crawl-runs.csv'), headers: ['id', 'organizationId', 'projectId', 'discoveryRunId', 'status', 'startedAt', 'completedAt', 'seedUrls', 'crawlBudget', 'queuedCount', 'visitedCount', 'successCount', 'failureCount', 'blockedCount', 'maxDepthReached', 'coverageStatus', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createSiteCrawlRun(input), serializeJsonFields, parseCrawlRun); }
  async findById(id) { return findById(this.repository, id, parseCrawlRun); }
  async list(filters = {}) { return list(this.repository, filters, parseCrawlRun).then(sortCreatedDesc); }
  async update(id, patch = {}) { return patchRecord(this.repository, id, { ...patch, updatedAt: patch.updatedAt || new Date().toISOString() }, parseCrawlRun, serializeJsonFields); }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

async function createUnique(repository, entity, serialize, parse) {
  const rows = await repository.readRecords();
  if (rows.some((row) => row.id === entity.id)) throw new Error(`Site intelligence record already exists: ${entity.id}`);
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
  const updated = parse({ ...rows[index], ...serializeJsonFields(changes) });
  rows[index] = serialize(updated);
  await repository.writeRecords(rows);
  return updated;
}

const parseJson = (value, fallback) => { try { return typeof value === 'string' && value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const serializeJsonFields = (entity) => Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value ?? {}) : String(value ?? '')]));
const parseDiscoveryRun = (row) => createSiteDiscoveryRun({ ...row, sourceTypes: parseJson(row.sourceTypes, []), limits: parseJson(row.limits, {}), discoveredCount: Number(row.discoveredCount), acceptedCount: Number(row.acceptedCount), rejectedCount: Number(row.rejectedCount), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseDiscoveredUrl = (row) => createDiscoveredUrl({ ...row, discoverySources: parseJson(row.discoverySources, []), minimumDepth: Number(row.minimumDepth), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseSitemapSource = (row) => createSitemapSource({ ...row, urlCount: Number(row.urlCount), childSitemapCount: Number(row.childSitemapCount), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseRobotsSnapshot = (row) => createRobotsSnapshot({ ...row, statusCode: Number(row.statusCode), declaredSitemaps: parseJson(row.declaredSitemaps, []), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseCrawlRun = (row) => createSiteCrawlRun({ ...row, seedUrls: parseJson(row.seedUrls, []), crawlBudget: parseJson(row.crawlBudget, {}), queuedCount: Number(row.queuedCount), visitedCount: Number(row.visitedCount), successCount: Number(row.successCount), failureCount: Number(row.failureCount), blockedCount: Number(row.blockedCount), maxDepthReached: Number(row.maxDepthReached), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
function mergeSources(existing = [], incoming = []) {
  const byType = new Map();
  for (const source of [...existing, ...incoming]) {
    const key = `${source.type || source.sourceType || source}:${source.sourceId || source.url || ''}`;
    byType.set(key, source && typeof source === 'object' ? source : { type: String(source) });
  }
  return [...byType.values()];
}
function sortCreatedDesc(items) { return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); }
function sortCreatedAsc(items) { return items.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)); }
