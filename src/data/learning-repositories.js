import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { canTransitionCandidate, createSeoLearningEvidence, createSeoLearningPattern, createSeoOptimizationCandidate } from '../models/learning.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LIMIT = 100;

export class SeoLearningEvidenceRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/seo-learning-evidence.csv'), headers: ['id', 'organizationId', 'projectId', 'subjectType', 'subjectId', 'evidenceType', 'changeId', 'changeSetId', 'impactObservationId', 'taskId', 'executionRecordId', 'projectPageId', 'contentItemId', 'keywordId', 'technicalIssueId', 'changeType', 'context', 'observedMetrics', 'impactDirection', 'evidenceCompleteness', 'dataFreshness', 'overlappingChangeCount', 'causalAttribution', 'sourceType', 'sourceId', 'observedAt', 'metadata', 'dedupeKey', 'createdAt'] });
  }
  async create(input) { const entity = createSeoLearningEvidence(input); return createUnique(this.repository, entity, (item) => item.dedupeKey === entity.dedupeKey, serializeJsonFields, parseEvidence); }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async findById(id) { return findById(this.repository, id, parseEvidence); }
  async findEquivalent(input) { const entity = createSeoLearningEvidence(input); return (await this.list({ organizationId: entity.organizationId, projectId: entity.projectId })).find((item) => item.dedupeKey === entity.dedupeKey) || null; }
  async listForProject({ organizationId, projectId, limit } = {}) { return limitList(await this.list({ organizationId, projectId }), limit); }
  async listForSubject({ organizationId, projectId, subjectType, subjectId, limit } = {}) { return limitList(await this.list({ organizationId, projectId, subjectType, subjectId }), limit); }
  async listForChangeType({ organizationId, projectId, changeType, limit } = {}) { return limitList(await this.list({ organizationId, projectId, changeType }), limit); }
  async listWithinTimeRange(filters = {}) { const { dateFrom, dateTo, limit, ...direct } = filters; return limitList((await this.list(direct)).filter((item) => inRange(item.observedAt, dateFrom, dateTo)), limit); }
  async list(filters = {}) { return list(this.repository, repoFilters(filters), parseEvidence).then(sortObservedDesc); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class SeoLearningPatternRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/seo-learning-patterns.csv'), headers: ['id', 'organizationId', 'projectId', 'patternType', 'patternKey', 'subjectType', 'context', 'sampleSize', 'directionCounts', 'completenessCounts', 'overlappingEvidenceCount', 'contradictoryEvidenceCount', 'evidenceStrength', 'freshness', 'status', 'evidenceIds', 'firstObservedAt', 'lastObservedAt', 'lastCalculatedAt', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { const entity = createSeoLearningPattern(input); return createUnique(this.repository, entity, (item) => item.organizationId === entity.organizationId && item.projectId === entity.projectId && item.patternType === entity.patternType && item.patternKey === entity.patternKey, serializeJsonFields, parsePattern); }
  async findById(id) { return findById(this.repository, id, parsePattern); }
  async findEquivalent(input) { const entity = createSeoLearningPattern(input); return (await this.list({ organizationId: entity.organizationId, projectId: entity.projectId, patternType: entity.patternType })).find((item) => item.patternKey === entity.patternKey) || null; }
  async listForProject({ organizationId, projectId, limit } = {}) { return limitList(await this.list({ organizationId, projectId }), limit); }
  async listByPatternType({ organizationId, projectId, patternType, limit } = {}) { return limitList(await this.list({ organizationId, projectId, patternType }), limit); }
  async listByEvidenceStrength({ organizationId, projectId, evidenceStrength, limit } = {}) { return limitList(await this.list({ organizationId, projectId, evidenceStrength }), limit); }
  async list(filters = {}) { return list(this.repository, repoFilters(filters), parsePattern).then((items) => items.sort((a, b) => new Date(b.lastCalculatedAt) - new Date(a.lastCalculatedAt))); }
  async update(id, changes = {}) { return patch(this.repository, id, { ...changes, updatedAt: changes.updatedAt || new Date().toISOString() }, parsePattern, serializeJsonFields); }
  async recalculate(id, changes = {}) { return this.update(id, changes); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class SeoOptimizationCandidateRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/seo-optimization-candidates.csv'), headers: ['id', 'organizationId', 'projectId', 'candidateType', 'subjectType', 'subjectId', 'title', 'summary', 'sourceType', 'sourceId', 'learningPatternId', 'impactObservationId', 'performanceSignalId', 'technicalIssueId', 'contentOpportunityId', 'evidenceStrength', 'evidenceSummary', 'priorityInputs', 'status', 'taskId', 'detectedAt', 'resolvedAt', 'metadata', 'dedupeKey', 'createdAt', 'updatedAt'] });
  }
  async create(input) { const entity = createSeoOptimizationCandidate(input); return createUnique(this.repository, entity, (item) => item.dedupeKey === entity.dedupeKey && ['new', 'reviewing', 'accepted'].includes(item.status), serializeJsonFields, parseCandidate); }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async findById(id) { return findById(this.repository, id, parseCandidate); }
  async findEquivalent(input) { const entity = createSeoOptimizationCandidate(input); return (await this.list({ organizationId: entity.organizationId, projectId: entity.projectId })).find((item) => item.dedupeKey === entity.dedupeKey) || null; }
  async listForProject({ organizationId, projectId, limit } = {}) { return limitList(await this.list({ organizationId, projectId }), limit); }
  async listByStatus({ organizationId, projectId, status, limit } = {}) { return limitList(await this.list({ organizationId, projectId, status }), limit); }
  async listByType({ organizationId, projectId, candidateType, limit } = {}) { return limitList(await this.list({ organizationId, projectId, candidateType }), limit); }
  async list(filters = {}) { return list(this.repository, repoFilters(filters), parseCandidate).then((items) => items.sort((a, b) => new Date(b.detectedAt) - new Date(a.detectedAt))); }
  async updateStatus(id, status, patchData = {}) { const current = await this.findById(id); if (!current) return null; if (!canTransitionCandidate(current.status, status)) throw new Error(`Invalid optimization candidate transition: ${current.status} -> ${status}`); return patch(this.repository, id, { ...patchData, status, updatedAt: patchData.updatedAt || new Date().toISOString() }, parseCandidate, serializeJsonFields); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

async function createUnique(repository, entity, duplicatePredicate, serialize, parse) {
  const rows = await repository.readRecords();
  if (rows.some((row) => row.id === entity.id)) throw new Error(`Learning record already exists: ${entity.id}`);
  const parsed = rows.map(parse);
  if (duplicatePredicate && parsed.some(duplicatePredicate)) return parsed.find(duplicatePredicate);
  rows.push(serialize(entity));
  await repository.writeRecords(rows);
  return parse(rows.at(-1));
}
async function findById(repository, id, parse) { return (await repository.readRecords()).map(parse).find((item) => item.id === id) || null; }
async function list(repository, filters, parse) { return (await repository.readRecords()).map(parse).filter((item) => Object.entries(filters).every(([key, value]) => value == null || value === '' || item[key] === value)); }
async function patch(repository, id, changes, parse, serialize) { const rows = await repository.readRecords(); const index = rows.findIndex((row) => row.id === id); if (index < 0) return null; const updated = parse({ ...rows[index], ...changes }); rows[index] = serialize(updated); await repository.writeRecords(rows); return updated; }
function repoFilters(filters = {}) { const { limit, offset, dateFrom, dateTo, ...rest } = filters; return rest; }
function limitList(items, limit = DEFAULT_LIMIT) { return items.slice(0, Math.min(Math.max(Number(limit || DEFAULT_LIMIT), 1), DEFAULT_LIMIT)); }
function inRange(value, from, to) { return (!from || value >= from) && (!to || value <= to); }
function sortObservedDesc(items) { return items.sort((a, b) => new Date(b.observedAt) - new Date(a.observedAt)); }
const parseJson = (value, fallback) => { try { return typeof value === 'string' && value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const serializeJsonFields = (entity) => Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value ?? {}) : String(value ?? '')]));
const parseEvidence = (row) => createSeoLearningEvidence({ ...row, context: parseJson(row.context, {}), observedMetrics: parseJson(row.observedMetrics, {}), overlappingChangeCount: Number(row.overlappingChangeCount), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parsePattern = (row) => createSeoLearningPattern({ ...row, sampleSize: Number(row.sampleSize), directionCounts: parseJson(row.directionCounts, {}), completenessCounts: parseJson(row.completenessCounts, {}), overlappingEvidenceCount: Number(row.overlappingEvidenceCount), contradictoryEvidenceCount: Number(row.contradictoryEvidenceCount), evidenceIds: parseJson(row.evidenceIds, []), context: parseJson(row.context, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseCandidate = (row) => createSeoOptimizationCandidate({ ...row, evidenceSummary: parseJson(row.evidenceSummary, {}), priorityInputs: parseJson(row.priorityInputs, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
