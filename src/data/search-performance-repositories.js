import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import {
  createPerformanceSyncRun,
  createSearchPerformanceRecord,
  createSearchPerformanceSignal,
  createSearchPerformanceSource
} from '../models/search-performance.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class SearchPerformanceSourceRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/search-performance-sources.csv'), headers: ['id', 'organizationId', 'projectId', 'provider', 'externalPropertyId', 'propertyType', 'status', 'connectedAt', 'lastSuccessfulSyncAt', 'lastAttemptedSyncAt', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const entity = createSearchPerformanceSource(input);
    return createUnique(this.repository, entity, (existing) => existing.organizationId === entity.organizationId && existing.projectId === entity.projectId && existing.provider === entity.provider && existing.externalPropertyId === entity.externalPropertyId, serializeJsonFields, parseSource);
  }
  async findById(id) { return findById(this.repository, id, parseSource); }
  async findForProject({ organizationId, projectId, provider }) { return (await this.list({ organizationId, projectId })).find((item) => !provider || item.provider === provider) || null; }
  async list(filters = {}) { return list(this.repository, filters, parseSource); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status) { return patch(this.repository, id, { status, updatedAt: new Date().toISOString() }, parseSource, serializeJsonFields); }
  async updateSyncState(id, state = {}) { return patch(this.repository, id, { ...state, updatedAt: new Date().toISOString() }, parseSource, serializeJsonFields); }
}

export class PerformanceSyncRunRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/performance-sync-runs.csv'), headers: ['id', 'organizationId', 'projectId', 'sourceId', 'periodStart', 'periodEnd', 'status', 'requestedDimensions', 'recordCount', 'provider', 'startedAt', 'completedAt', 'partial', 'truncated', 'errorSummary', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createPerformanceSyncRun(input), null, serializeJsonFields, parseSyncRun); }
  async findById(id) { return findById(this.repository, id, parseSyncRun); }
  async list(filters = {}) { return list(this.repository, filters, parseSyncRun).then((items) => items.sort((a, b) => new Date(b.startedAt || b.createdAt) - new Date(a.startedAt || a.createdAt))); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patchData = {}) { return patch(this.repository, id, { ...patchData, status, updatedAt: new Date().toISOString() }, parseSyncRun, serializeJsonFields); }
  async complete(id, patchData = {}) { return this.updateStatus(id, patchData.partial || patchData.truncated ? 'completed_with_warnings' : 'completed', { ...patchData, completedAt: patchData.completedAt || new Date().toISOString() }); }
  async fail(id, errorSummary, patchData = {}) { return this.updateStatus(id, 'failed', { ...patchData, errorSummary, completedAt: patchData.completedAt || new Date().toISOString() }); }
}

export class SearchPerformanceRecordRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/search-performance-records.csv'), headers: ['id', 'organizationId', 'projectId', 'sourceId', 'syncRunId', 'date', 'query', 'normalizedQuery', 'pageUrl', 'normalizedPageUrl', 'country', 'device', 'searchAppearance', 'searchType', 'clicks', 'impressions', 'ctr', 'averagePosition', 'provider', 'observationKey', 'createdAt'] });
  }
  async create(input) {
    const entity = createSearchPerformanceRecord(input);
    return createUnique(this.repository, entity, (existing) => existing.observationKey === entity.observationKey, serializeJsonFields, parseRecord);
  }
  async createMany(inputs = []) {
    const created = [];
    for (const input of inputs) created.push(await this.create(input));
    return created;
  }
  async findById(id) { return findById(this.repository, id, parseRecord); }
  async list(filters = {}) {
    const { dateFrom, dateTo, ...direct } = filters;
    return list(this.repository, direct, parseRecord).then((items) => items.filter((item) => inRange(item.date, dateFrom, dateTo)).sort((a, b) => a.date.localeCompare(b.date) || a.normalizedQuery.localeCompare(b.normalizedQuery)));
  }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class SearchPerformanceSignalRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/search-performance-signals.csv'), headers: ['id', 'organizationId', 'projectId', 'signalType', 'query', 'keywordId', 'projectPageId', 'contentItemId', 'periodStart', 'periodEnd', 'priority', 'evidence', 'status', 'detectedAt', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const entity = createSearchPerformanceSignal(input);
    const existing = (await this.list({ organizationId: entity.organizationId, projectId: entity.projectId, signalType: entity.signalType }))
      .find((item) => isOpen(item.status) && sameSignalContext(item, entity));
    if (existing) return existing;
    return createUnique(this.repository, entity, null, serializeJsonFields, parseSignal);
  }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async findById(id) { return findById(this.repository, id, parseSignal); }
  async list(filters = {}) { return list(this.repository, filters, parseSignal); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patchData = {}) { return patch(this.repository, id, { ...patchData, status, updatedAt: new Date().toISOString() }, parseSignal, serializeJsonFields); }
}

async function createUnique(repository, entity, duplicatePredicate, serialize, parse) {
  const rows = await repository.readRecords();
  if (rows.some((row) => row.id === entity.id)) throw new Error(`Search performance record already exists: ${entity.id}`);
  if (duplicatePredicate && rows.map(parse).some(duplicatePredicate)) return rows.map(parse).find(duplicatePredicate);
  rows.push(serialize(entity));
  await repository.writeRecords(rows);
  return parse(rows.at(-1));
}
async function findById(repository, id, parse) { return (await repository.readRecords()).map(parse).find((item) => item.id === id) || null; }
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

function sameSignalContext(left, right) {
  return left.query === right.query
    && left.keywordId === right.keywordId
    && left.projectPageId === right.projectPageId
    && left.contentItemId === right.contentItemId
    && left.periodStart === right.periodStart
    && left.periodEnd === right.periodEnd
    && stableJson(left.evidence?.context || left.evidence) === stableJson(right.evidence?.context || right.evidence);
}
function isOpen(status) { return ['new', 'reviewing', 'accepted'].includes(status); }
function stableJson(value) { return JSON.stringify(value || {}, Object.keys(value || {}).sort()); }
function inRange(date, from, to) { return (!from || date >= from) && (!to || date <= to); }
const parseJson = (value, fallback) => { try { return typeof value === 'string' && value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const serializeJsonFields = (entity) => Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value ?? {}) : String(value ?? '')]));
const parseSource = (row) => createSearchPerformanceSource({ ...row, metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseSyncRun = (row) => createPerformanceSyncRun({ ...row, requestedDimensions: parseJson(row.requestedDimensions, []), recordCount: Number(row.recordCount), partial: row.partial === true || row.partial === 'true', truncated: row.truncated === true || row.truncated === 'true', metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseRecord = (row) => createSearchPerformanceRecord({ ...row, clicks: Number(row.clicks), impressions: Number(row.impressions), ctr: row.ctr === '' ? null : Number(row.ctr), averagePosition: row.averagePosition === '' ? null : Number(row.averagePosition) }, { now: row.createdAt || new Date().toISOString() });
const parseSignal = (row) => createSearchPerformanceSignal({ ...row, evidence: parseJson(row.evidence, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
