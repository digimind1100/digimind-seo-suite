import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createSeoStrategyPlan, createStrategicRecommendation, createStrategyConstraint, createStrategyReview } from '../models/strategy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class SeoStrategyPlanRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/seo-strategy-plans.csv'), headers: ['id', 'organizationId', 'projectId', 'strategyType', 'status', 'planningHorizon', 'goalReferences', 'opportunityReferences', 'constraintReferences', 'strategicThemes', 'recommendationReferences', 'policyId', 'policyVersion', 'generatedAt', 'supersedesStrategyPlanId', 'createdBy', 'inputSnapshotFingerprint', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createSeoStrategyPlan(input), parsePlan); }
  async findById(id) { return findById(this.repository, id, parsePlan); }
  async list(filters = {}) { return list(this.repository, filters, parsePlan).then((items) => items.sort((a, b) => new Date(b.generatedAt) - new Date(a.generatedAt))); }
  async findCurrent({ organizationId, projectId, strategyType = 'project_strategy' } = {}) { return (await this.list({ organizationId, projectId, strategyType })).find((item) => !['superseded', 'expired', 'rejected'].includes(item.status)) || null; }
  async update(id, patch = {}) { return patchRecord(this.repository, id, { ...patch, updatedAt: patch.updatedAt || new Date().toISOString() }, parsePlan); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class StrategicRecommendationRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/strategy-recommendations.csv'), headers: ['id', 'strategyPlanId', 'organizationId', 'projectId', 'title', 'summary', 'category', 'opportunityReferences', 'goalReferences', 'priorityBand', 'priorityRationale', 'impactPotential', 'urgency', 'effort', 'risk', 'evidenceStrength', 'businessAlignment', 'freshness', 'dependencyReferences', 'constraintReferences', 'recommendedSequence', 'planningHorizon', 'status', 'explanation', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createStrategicRecommendation(input), parseRecommendation); }
  async findById(id) { return findById(this.repository, id, parseRecommendation); }
  async list(filters = {}) { return list(this.repository, filters, parseRecommendation); }
  async update(id, patch = {}) { return patchRecord(this.repository, id, { ...patch, updatedAt: patch.updatedAt || new Date().toISOString() }, parseRecommendation); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class StrategyConstraintRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/strategy-constraints.csv'), headers: ['id', 'organizationId', 'projectId', 'type', 'name', 'description', 'classification', 'status', 'source', 'effectiveFrom', 'expiresAt', 'createdBy', 'metadata', 'createdAt', 'updatedAt'] });
  }
  async create(input) { return createUnique(this.repository, createStrategyConstraint(input), parseConstraint); }
  async findById(id) { return findById(this.repository, id, parseConstraint); }
  async list(filters = {}) { return list(this.repository, filters, parseConstraint); }
  async update(id, patch = {}) { return patchRecord(this.repository, id, { ...patch, updatedAt: patch.updatedAt || new Date().toISOString() }, parseConstraint); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class StrategyReviewRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/strategy-reviews.csv'), headers: ['id', 'organizationId', 'projectId', 'strategyPlanId', 'action', 'selectedRecommendationIds', 'systemRecommendation', 'humanDecision', 'actorUserId', 'reason', 'createdAt', 'metadata'] });
  }
  async create(input) { return createUnique(this.repository, createStrategyReview(input), parseReview); }
  async findById(id) { return findById(this.repository, id, parseReview); }
  async list(filters = {}) { return list(this.repository, filters, parseReview); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

async function createUnique(repository, entity, parse) { const rows = await repository.readRecords(); if (rows.some((row) => row.id === entity.id)) throw new Error(`Strategy record already exists: ${entity.id}`); rows.push(serialize(entity)); await repository.writeRecords(rows); return parse(rows.at(-1)); }
async function findById(repository, id, parse) { return (await repository.readRecords()).map(parse).find((item) => item.id === id) || null; }
async function list(repository, filters, parse) { return (await repository.readRecords()).map(parse).filter((item) => Object.entries(filters).every(([key, value]) => value == null || value === '' || item[key] === value)); }
async function patchRecord(repository, id, changes, parse) { const rows = await repository.readRecords(); const index = rows.findIndex((row) => row.id === id); if (index < 0) return null; const updated = parse({ ...rows[index], ...serialize(changes) }); rows[index] = serialize(updated); await repository.writeRecords(rows); return updated; }

const parseJson = (value, fallback) => { try { return typeof value === 'string' && value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const serialize = (entity) => Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, typeof value === 'object' ? JSON.stringify(value ?? {}) : String(value ?? '')]));
const parsePlan = (row) => createSeoStrategyPlan({ ...row, goalReferences: parseJson(row.goalReferences, []), opportunityReferences: parseJson(row.opportunityReferences, []), constraintReferences: parseJson(row.constraintReferences, []), strategicThemes: parseJson(row.strategicThemes, []), recommendationReferences: parseJson(row.recommendationReferences, []), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseRecommendation = (row) => createStrategicRecommendation({ ...row, opportunityReferences: parseJson(row.opportunityReferences, []), goalReferences: parseJson(row.goalReferences, []), priorityRationale: parseJson(row.priorityRationale, {}), dependencyReferences: parseJson(row.dependencyReferences, []), constraintReferences: parseJson(row.constraintReferences, []), recommendedSequence: parseJson(row.recommendedSequence, {}), explanation: parseJson(row.explanation, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseConstraint = (row) => createStrategyConstraint({ ...row, metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseReview = (row) => createStrategyReview({ ...row, selectedRecommendationIds: parseJson(row.selectedRecommendationIds, []), systemRecommendation: parseJson(row.systemRecommendation, {}), humanDecision: parseJson(row.humanDecision, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
