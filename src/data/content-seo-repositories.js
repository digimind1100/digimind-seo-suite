import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import {
  createContentAnalysisSnapshot,
  createContentBrief,
  createContentItem,
  createContentOpportunity
} from '../models/content-seo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class ContentItemRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/content-items.csv'), headers: ['id', 'organizationId', 'projectId', 'projectPageId', 'contentType', 'title', 'slug', 'status', 'primaryKeywordId', 'secondaryKeywordIds', 'searchIntent', 'topic', 'language', 'wordCount', 'publishedAt', 'lastReviewedAt', 'source', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const entity = createContentItem(input);
    return createUnique(this.repository, entity, (existing) => {
      if (existing.organizationId !== entity.organizationId || existing.projectId !== entity.projectId) return false;
      if (entity.slug && existing.slug === entity.slug && existing.status !== 'archived') return true;
      return Boolean(entity.projectPageId && entity.status !== 'archived' && existing.projectPageId === entity.projectPageId && existing.status !== 'archived');
    }, serializeJsonFields, parseContentItem);
  }
  async findById(id) { return findById(this.repository, id, parseContentItem); }
  async list(filters = {}) { return list(this.repository, filters, parseContentItem); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status) { return patch(this.repository, id, { status, updatedAt: new Date().toISOString() }, parseContentItem, serializeJsonFields); }
  async updateKeywords(id, { primaryKeywordId = '', secondaryKeywordIds = [], searchIntent = undefined } = {}) {
    return patch(this.repository, id, { primaryKeywordId, secondaryKeywordIds, ...(searchIntent ? { searchIntent } : {}), updatedAt: new Date().toISOString() }, parseContentItem, serializeJsonFields);
  }
  async updatePage(id, projectPageId) { return patch(this.repository, id, { projectPageId, updatedAt: new Date().toISOString() }, parseContentItem, serializeJsonFields); }
  async updateReviewTimestamp(id, lastReviewedAt = new Date().toISOString()) { return patch(this.repository, id, { lastReviewedAt, updatedAt: new Date().toISOString() }, parseContentItem, serializeJsonFields); }
}

export class ContentAnalysisSnapshotRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/content-analysis-snapshots.csv'), headers: ['id', 'organizationId', 'projectId', 'contentItemId', 'projectPageId', 'capturedAt', 'sourceSnapshotId', 'analysis', 'metadata', 'createdAt'] });
  }
  async create(input) { return createUnique(this.repository, createContentAnalysisSnapshot(input), null, serializeJsonFields, parseAnalysisSnapshot); }
  async findById(id) { return findById(this.repository, id, parseAnalysisSnapshot); }
  async getLatestForContent(contentItemId, filters = {}) { return (await this.listForContent(contentItemId, filters))[0] || null; }
  async listForContent(contentItemId, filters = {}) { return this.list({ ...filters, contentItemId }); }
  async list(filters = {}) { return list(this.repository, filters, parseAnalysisSnapshot).then(sortCapturedDesc); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class ContentOpportunityRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/content-opportunities.csv'), headers: ['id', 'organizationId', 'projectId', 'opportunityType', 'keywordId', 'contentItemId', 'projectPageId', 'competitorId', 'priority', 'status', 'evidence', 'source', 'detectedAt', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const entity = createContentOpportunity(input);
    const existing = (await this.list({ organizationId: entity.organizationId, projectId: entity.projectId, opportunityType: entity.opportunityType }))
      .find((item) => isOpen(item.status) && sameOpportunityContext(item, entity));
    if (existing) return existing;
    return createUnique(this.repository, entity, null, serializeJsonFields, parseOpportunity);
  }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async findById(id) { return findById(this.repository, id, parseOpportunity); }
  async list(filters = {}) { return list(this.repository, filters, parseOpportunity); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patchData = {}) { return patch(this.repository, id, { ...patchData, status, updatedAt: new Date().toISOString() }, parseOpportunity, serializeJsonFields); }
}

export class ContentBriefRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/content-briefs.csv'), headers: ['id', 'organizationId', 'projectId', 'keywordId', 'marketId', 'contentItemId', 'title', 'objective', 'searchIntent', 'targetPageType', 'recommendedSections', 'supportingKeywords', 'competitorEvidence', 'serpEvidence', 'status', 'createdBy', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createContentBrief(input), null, serializeJsonFields, parseBrief); }
  async findById(id) { return findById(this.repository, id, parseBrief); }
  async list(filters = {}) { return list(this.repository, filters, parseBrief); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patchData = {}) { return patch(this.repository, id, { ...patchData, status, updatedAt: new Date().toISOString() }, parseBrief, serializeJsonFields); }
}

async function createUnique(repository, entity, duplicatePredicate, serialize, parse) {
  const rows = await repository.readRecords();
  if (rows.some((row) => row.id === entity.id)) throw new Error(`Content SEO record already exists: ${entity.id}`);
  if (duplicatePredicate && rows.map(parse).some(duplicatePredicate)) throw new Error('Duplicate content SEO record.');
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

function sameOpportunityContext(left, right) {
  return left.keywordId === right.keywordId
    && left.contentItemId === right.contentItemId
    && left.projectPageId === right.projectPageId
    && left.competitorId === right.competitorId
    && stableJson(left.evidence?.context || left.evidence) === stableJson(right.evidence?.context || right.evidence);
}
function isOpen(status) { return ['new', 'reviewing', 'accepted'].includes(status); }
function stableJson(value) { return JSON.stringify(value || {}, Object.keys(value || {}).sort()); }
function sortCapturedDesc(items) { return items.sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt)); }
const parseJson = (value, fallback) => { try { return typeof value === 'string' && value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const serializeJsonFields = (entity) => Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value ?? {}) : String(value ?? '')]));
const parseContentItem = (row) => createContentItem({ ...row, secondaryKeywordIds: parseJson(row.secondaryKeywordIds, []), wordCount: Number(row.wordCount), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseAnalysisSnapshot = (row) => createContentAnalysisSnapshot({ ...row, analysis: parseJson(row.analysis, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseOpportunity = (row) => createContentOpportunity({ ...row, evidence: parseJson(row.evidence, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseBrief = (row) => createContentBrief({ ...row, recommendedSections: parseJson(row.recommendedSections, []), supportingKeywords: parseJson(row.supportingKeywords, []), competitorEvidence: parseJson(row.competitorEvidence, []), serpEvidence: parseJson(row.serpEvidence, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
