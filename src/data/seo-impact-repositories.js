import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import {
  canTransitionChange,
  canTransitionImpactObservation,
  createSeoChange,
  createSeoChangeSet,
  createSeoImpactObservation
} from '../models/seo-impact.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LIMIT = 100;

export class SeoChangeRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/seo-changes.csv'), headers: ['id', 'organizationId', 'projectId', 'changeSetId', 'changeType', 'title', 'description', 'status', 'appliedAt', 'recordedAt', 'initiatedBy', 'performedBy', 'sourceType', 'sourceId', 'taskId', 'approvalId', 'executionRecordId', 'operationalRunId', 'jobId', 'affectedEntities', 'revertedChangeId', 'revertedByChangeId', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createSeoChange(input), null, serializeJsonFields, parseChange); }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async findById(id) { return findById(this.repository, id, parseChange); }
  async listForProject({ organizationId, projectId, limit } = {}) { return limitList(await this.list({ organizationId, projectId }), limit); }
  async listForEntity({ organizationId, projectId, entityType, entityId, limit } = {}) {
    return limitList((await this.list({ organizationId, projectId })).filter((item) => item.affectedEntities.some((entity) => entity.entityType === entityType && entity.entityId === entityId)), limit);
  }
  async listForChangeSet(changeSetId, filters = {}) { return limitList(await this.list({ ...filters, changeSetId }), filters.limit); }
  async listWithinTimeRange(filters = {}) {
    const { dateFrom, dateTo, limit, ...direct } = filters;
    return limitList((await this.list(direct)).filter((item) => inRange(item.appliedAt || item.recordedAt, dateFrom, dateTo)), limit);
  }
  async list(filters = {}) { return list(this.repository, repoFilters(filters), parseChange).then(sortChangeDesc); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patchData = {}) {
    const current = await this.findById(id);
    if (!current) return null;
    if (!canTransitionChange(current.status, status)) throw new Error(`Invalid SEO change transition: ${current.status} -> ${status}`);
    return patch(this.repository, id, { ...patchData, status, updatedAt: patchData.updatedAt || new Date().toISOString() }, parseChange, serializeJsonFields);
  }
  async linkRevertedBy(id, revertedByChangeId) { return patch(this.repository, id, { revertedByChangeId, updatedAt: new Date().toISOString() }, parseChange, serializeJsonFields); }
}

export class SeoChangeSetRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/seo-change-sets.csv'), headers: ['id', 'organizationId', 'projectId', 'title', 'description', 'sourceType', 'sourceId', 'taskId', 'operationalRunId', 'status', 'appliedAt', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createSeoChangeSet(input), null, serializeJsonFields, parseChangeSet); }
  async findById(id) { return findById(this.repository, id, parseChangeSet); }
  async listForProject({ organizationId, projectId, limit } = {}) { return limitList(await this.list({ organizationId, projectId }), limit); }
  async listWithinTimeRange(filters = {}) {
    const { dateFrom, dateTo, limit, ...direct } = filters;
    return limitList((await this.list(direct)).filter((item) => inRange(item.appliedAt || item.createdAt, dateFrom, dateTo)), limit);
  }
  async list(filters = {}) { return list(this.repository, repoFilters(filters), parseChangeSet).then(sortChangeDesc); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patchData = {}) {
    const current = await this.findById(id);
    if (!current) return null;
    if (!canTransitionChange(current.status, status)) throw new Error(`Invalid SEO change set transition: ${current.status} -> ${status}`);
    return patch(this.repository, id, { ...patchData, status, updatedAt: patchData.updatedAt || new Date().toISOString() }, parseChangeSet, serializeJsonFields);
  }
}

export class SeoImpactObservationRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/seo-impact-observations.csv'), headers: ['id', 'organizationId', 'projectId', 'changeId', 'changeSetId', 'affectedEntityType', 'affectedEntityId', 'baselineWindow', 'observationWindow', 'beforeEvidence', 'afterEvidence', 'comparison', 'impactDirection', 'evidenceStatus', 'evidenceCompleteness', 'temporalAssociation', 'overlappingChangeIds', 'overlappingChangeCount', 'causalAttribution', 'status', 'observedAt', 'completedAt', 'metadata', 'dedupeKey', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const entity = createSeoImpactObservation(input);
    return createUnique(this.repository, entity, (existing) => existing.dedupeKey === entity.dedupeKey, serializeJsonFields, parseObservation);
  }
  async findById(id) { return findById(this.repository, id, parseObservation); }
  async findEquivalent(input = {}) {
    const entity = createSeoImpactObservation(input);
    return (await this.list({ organizationId: entity.organizationId, projectId: entity.projectId })).find((item) => item.dedupeKey === entity.dedupeKey) || null;
  }
  async listForProject({ organizationId, projectId, limit } = {}) { return limitList(await this.list({ organizationId, projectId }), limit); }
  async listForChange(changeId, filters = {}) { return limitList(await this.list({ ...filters, changeId }), filters.limit); }
  async listForEntity({ organizationId, projectId, entityType, entityId, limit } = {}) { return limitList(await this.list({ organizationId, projectId, affectedEntityType: entityType, affectedEntityId: entityId }), limit); }
  async listWithinTimeRange(filters = {}) {
    const { dateFrom, dateTo, limit, ...direct } = filters;
    return limitList((await this.list(direct)).filter((item) => inRange(item.observedAt || item.createdAt, dateFrom, dateTo)), limit);
  }
  async list(filters = {}) { return list(this.repository, repoFilters(filters), parseObservation).then(sortObservationDesc); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patchData = {}) {
    const current = await this.findById(id);
    if (!current) return null;
    if (!canTransitionImpactObservation(current.status, status)) throw new Error(`Invalid impact observation transition: ${current.status} -> ${status}`);
    return patch(this.repository, id, { ...patchData, status, updatedAt: patchData.updatedAt || new Date().toISOString() }, parseObservation, serializeJsonFields);
  }
}

async function createUnique(repository, entity, duplicatePredicate, serialize, parse) {
  const rows = await repository.readRecords();
  if (rows.some((row) => row.id === entity.id)) throw new Error(`SEO impact record already exists: ${entity.id}`);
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
function repoFilters(filters = {}) { const { limit, offset, dateFrom, dateTo, entityType, entityId, ...rest } = filters; return rest; }
function limitList(items, limit = DEFAULT_LIMIT) { return items.slice(0, Math.min(Math.max(Number(limit || DEFAULT_LIMIT), 1), DEFAULT_LIMIT)); }
function inRange(value, from, to) { return (!from || value >= from) && (!to || value <= to); }
function sortChangeDesc(items) { return items.sort((a, b) => new Date(b.appliedAt || b.recordedAt || b.createdAt) - new Date(a.appliedAt || a.recordedAt || a.createdAt)); }
function sortObservationDesc(items) { return items.sort((a, b) => new Date(b.observedAt || b.createdAt) - new Date(a.observedAt || a.createdAt)); }
const parseJson = (value, fallback) => { try { return typeof value === 'string' && value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const serializeJsonFields = (entity) => Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value ?? {}) : String(value ?? '')]));
const parseChange = (row) => createSeoChange({ ...row, affectedEntities: parseJson(row.affectedEntities, []), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseChangeSet = (row) => createSeoChangeSet({ ...row, metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseObservation = (row) => createSeoImpactObservation({ ...row, baselineWindow: parseJson(row.baselineWindow, {}), observationWindow: parseJson(row.observationWindow, {}), beforeEvidence: parseJson(row.beforeEvidence, {}), afterEvidence: parseJson(row.afterEvidence, {}), comparison: parseJson(row.comparison, {}), evidenceCompleteness: parseJson(row.evidenceCompleteness, {}), overlappingChangeIds: parseJson(row.overlappingChangeIds, []), overlappingChangeCount: Number(row.overlappingChangeCount), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
