import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createAiIntelligenceRequest, createAiIntelligenceResult, createAiReviewRecord, createAiUsageRecord } from '../models/ai-intelligence.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class AiIntelligenceRequestRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/ai-intelligence-requests.csv'), headers: ['id', 'organizationId', 'projectId', 'requestedBy', 'capability', 'capabilityVersion', 'targetReferences', 'questionOrInstruction', 'contextPolicy', 'status', 'providerPreference', 'createdAt', 'startedAt', 'completedAt', 'requestFingerprint', 'metadata'] });
  }
  async create(input) { return createUnique(this.repository, createAiIntelligenceRequest(input), parseRequest); }
  async findById(id) { return findById(this.repository, id, parseRequest); }
  async list(filters = {}) { return list(this.repository, filters, parseRequest); }
  async update(id, entity) { return patchRecord(this.repository, id, entity, parseRequest); }
}

export class AiIntelligenceResultRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/ai-intelligence-results.csv'), headers: ['id', 'organizationId', 'projectId', 'requestId', 'capability', 'capabilityVersion', 'provider', 'modelReference', 'promptTemplateId', 'promptVersion', 'modelPolicyVersion', 'contextFingerprint', 'status', 'summary', 'observations', 'inferences', 'recommendations', 'unknowns', 'conflicts', 'evidenceReferences', 'groundingStatus', 'usage', 'freshness', 'generatedAt', 'expiresAt', 'metadata'] });
  }
  async create(input) { return createUnique(this.repository, createAiIntelligenceResult(input), parseResult); }
  async findById(id) { return findById(this.repository, id, parseResult); }
  async findByRequestId(requestId) { return (await this.list({ requestId }))[0] || null; }
  async findReusable({ organizationId, projectId, requestFingerprint }) {
    return (await this.list({ organizationId, projectId })).find((item) => item.metadata?.requestFingerprint === requestFingerprint && item.freshness !== 'stale') || null;
  }
  async list(filters = {}) { return list(this.repository, filters, parseResult); }
}

export class AiUsageRecordRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/ai-usage-records.csv'), headers: ['id', 'requestId', 'organizationId', 'projectId', 'provider', 'modelReference', 'capability', 'inputUnits', 'outputUnits', 'cachedInputUnits', 'estimatedCost', 'actualCost', 'currency', 'providerCallMade', 'createdAt', 'metadata'] });
  }
  async create(input) { return createUnique(this.repository, createAiUsageRecord(input), parseUsage); }
  async list(filters = {}) { return list(this.repository, filters, parseUsage); }
}

export class AiReviewRecordRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/ai-review-records.csv'), headers: ['id', 'organizationId', 'projectId', 'resultId', 'requestId', 'decision', 'actorUserId', 'reason', 'originalAiResult', 'createdAt', 'metadata'] });
  }
  async create(input) { return createUnique(this.repository, createAiReviewRecord(input), parseReview); }
  async list(filters = {}) { return list(this.repository, filters, parseReview); }
}

async function createUnique(repository, entity, parse) { const rows = await repository.readRecords(); if (rows.some((row) => row.id === entity.id)) throw new Error(`AI record already exists: ${entity.id}`); rows.push(serialize(entity)); await repository.writeRecords(rows); return parse(rows.at(-1)); }
async function findById(repository, id, parse) { return (await repository.readRecords()).map(parse).find((item) => item.id === id) || null; }
async function list(repository, filters, parse) { return (await repository.readRecords()).map(parse).filter((item) => Object.entries(filters).every(([key, value]) => value == null || value === '' || item[key] === value)); }
async function patchRecord(repository, id, entity, parse) { const rows = await repository.readRecords(); const index = rows.findIndex((row) => row.id === id); if (index < 0) return null; rows[index] = serialize(entity); await repository.writeRecords(rows); return parse(rows[index]); }

const parseJson = (value, fallback) => { try { return typeof value === 'string' && value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const serialize = (entity) => Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, value === null || value === undefined ? '' : (typeof value === 'object' ? JSON.stringify(value) : String(value))]));
const parseRequest = (row) => createAiIntelligenceRequest({ ...row, targetReferences: parseJson(row.targetReferences, []), contextPolicy: parseJson(row.contextPolicy, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseResult = (row) => createAiIntelligenceResult({ ...row, observations: parseJson(row.observations, []), inferences: parseJson(row.inferences, []), recommendations: parseJson(row.recommendations, []), unknowns: parseJson(row.unknowns, []), conflicts: parseJson(row.conflicts, []), evidenceReferences: parseJson(row.evidenceReferences, []), usage: parseJson(row.usage, {}), metadata: parseJson(row.metadata, {}) }, { now: row.generatedAt || new Date().toISOString() });
const parseUsage = (row) => createAiUsageRecord({ ...row, inputUnits: Number(row.inputUnits || 0), outputUnits: Number(row.outputUnits || 0), cachedInputUnits: Number(row.cachedInputUnits || 0), estimatedCost: row.estimatedCost === '' ? null : Number(row.estimatedCost), actualCost: row.actualCost === '' ? null : Number(row.actualCost), providerCallMade: row.providerCallMade === 'true', metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
const parseReview = (row) => createAiReviewRecord({ ...row, originalAiResult: parseJson(row.originalAiResult, {}), metadata: parseJson(row.metadata, {}) }, { now: row.createdAt || new Date().toISOString() });
