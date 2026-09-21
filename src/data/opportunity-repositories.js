import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createOpportunityRelationship, createUnifiedSeoOpportunity } from '../models/opportunities.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class UnifiedSeoOpportunityRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/unified-seo-opportunities.csv'), headers: ['id', 'organizationId', 'projectId', 'opportunityType', 'category', 'title', 'summary', 'status', 'scope', 'primaryEntityType', 'primaryEntityId', 'sourceReferences', 'evidenceReferences', 'entityReferences', 'priorityDimensions', 'freshness', 'fingerprint', 'taskId', 'recurrenceOfOpportunityId', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) {
    const entity = createUnifiedSeoOpportunity(input);
    const existing = await this.findByFingerprint({ organizationId: entity.organizationId, projectId: entity.projectId, fingerprint: entity.fingerprint });
    if (existing) return this.refresh(existing.id, entity);
    return createUnique(this.repository, entity, serializeJsonFields, parseOpportunity);
  }
  async refresh(id, input = {}) {
    const current = await this.findById(id);
    if (!current) return null;
    return patchRecord(this.repository, id, {
      sourceReferences: mergeRefs(current.sourceReferences, input.sourceReferences),
      evidenceReferences: mergeRefs(current.evidenceReferences, input.evidenceReferences),
      entityReferences: mergeRefs(current.entityReferences, input.entityReferences),
      priorityDimensions: input.priorityDimensions || current.priorityDimensions,
      freshness: input.freshness || current.freshness,
      metadata: { ...current.metadata, ...(input.metadata || {}), refreshedAt: new Date().toISOString() },
      updatedAt: new Date().toISOString()
    }, parseOpportunity, serializeJsonFields);
  }
  async findById(id) { return findById(this.repository, id, parseOpportunity); }
  async findByFingerprint({ organizationId, projectId, fingerprint }) { return (await this.list({ organizationId, projectId, fingerprint }))[0] || null; }
  async list(filters = {}) { return list(this.repository, filters, parseOpportunity).then((items) => items.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))); }
  async update(id, patch = {}) { return patchRecord(this.repository, id, { ...patch, updatedAt: patch.updatedAt || new Date().toISOString() }, parseOpportunity, serializeJsonFields); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class OpportunityRelationshipRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/opportunity-relationships.csv'), headers: ['id', 'organizationId', 'projectId', 'fromOpportunityId', 'toOpportunityId', 'relationshipType', 'evidence', 'createdAt'] });
  }
  async create(input) {
    const entity = createOpportunityRelationship(input);
    const existing = (await this.list({ organizationId: entity.organizationId, projectId: entity.projectId, fromOpportunityId: entity.fromOpportunityId, toOpportunityId: entity.toOpportunityId, relationshipType: entity.relationshipType }))[0];
    if (existing) return existing;
    return createUnique(this.repository, entity, serializeJsonFields, parseRelationship);
  }
  async findById(id) { return findById(this.repository, id, parseRelationship); }
  async list(filters = {}) { return list(this.repository, filters, parseRelationship); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

async function createUnique(repository, entity, serialize, parse) {
  const rows = await repository.readRecords();
  if (rows.some((row) => row.id === entity.id)) throw new Error(`Opportunity record already exists: ${entity.id}`);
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
const parseOpportunity = (row) => createUnifiedSeoOpportunity({ ...row, sourceReferences: parseJson(row.sourceReferences, []), evidenceReferences: parseJson(row.evidenceReferences, []), entityReferences: parseJson(row.entityReferences, []), priorityDimensions: parseJson(row.priorityDimensions, {}), freshness: parseJson(row.freshness, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseRelationship = (row) => createOpportunityRelationship({ ...row, evidence: parseJson(row.evidence, {}) }, { now: row.createdAt || new Date().toISOString() });
function mergeRefs(a = [], b = []) {
  const map = new Map();
  for (const ref of [...(a || []), ...(b || [])]) map.set(`${ref.entityType}:${ref.entityId}:${ref.relationship || ''}:${ref.sourceDomain || ref.sourceType || ''}`, ref);
  return [...map.values()];
}
