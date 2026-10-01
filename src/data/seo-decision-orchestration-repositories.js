import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import {
  createActionCandidate,
  createActionConflict,
  createActionDependency,
  createActionVerification,
  createProgressionAssessment,
  createSeoDecision,
  createVerificationPlan
} from '../models/seo-decision-orchestration.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const jsonFields = new Set([
  'provenance',
  'rationale',
  'evidenceState',
  'actionCandidateIds',
  'policyReferences',
  'metadata',
  'target',
  'scope',
  'parameters',
  'evidenceReferences',
  'preconditions',
  'preconditionState',
  'actionCandidateIds',
  'resolution',
  'resolutionHistory',
  'observationWindow',
  'requiredEvidenceTypes',
  'observations',
  'changeQualification',
  'blockers',
  'warnings',
  'policyVersions'
]);

class OrchestrationRepository {
  constructor({ filePath, headers, createEntity }) {
    this.repository = new CsvRepository({ filePath, headers });
    this.createEntity = createEntity;
  }

  async create(input) {
    const entity = this.createEntity(input);
    const records = await this.repository.readRecords();
    if (records.some((record) => record.id === entity.id)) throw new Error(`orchestration_record_exists:${entity.id}`);
    records.push(serialize(entity));
    await this.repository.writeRecords(records);
    return this.parse(records.at(-1));
  }

  async findById(id) {
    const records = await this.repository.readRecords();
    const record = records.find((item) => item.id === id || item.decisionId === id || item.actionCandidateId === id || item.dependencyId === id || item.conflictId === id || item.verificationPlanId === id || item.verificationId === id || item.assessmentId === id);
    return record ? this.parse(record) : null;
  }

  async list(filters = {}) {
    const records = await this.repository.readRecords();
    return records.map((record) => this.parse(record)).filter((item) => matches(item, filters));
  }

  async update(id, patch = {}, { expectedRecordVersion } = {}) {
    const records = await this.repository.readRecords();
    const index = records.findIndex((item) => item.id === id || item.decisionId === id || item.actionCandidateId === id || item.dependencyId === id || item.conflictId === id || item.verificationPlanId === id || item.verificationId === id || item.assessmentId === id);
    if (index < 0) throw new Error('orchestration_record_not_found');
    const current = this.parse(records[index]);
    if (expectedRecordVersion !== undefined && Number(current.recordVersion || 0) !== Number(expectedRecordVersion)) throw new Error('concurrency_conflict');
    const next = this.createEntity({
      ...current,
      ...patch,
      id: current.id,
      recordVersion: patch.recordVersion ?? (current.recordVersion ? Number(current.recordVersion) + 1 : current.recordVersion),
      updatedAt: patch.updatedAt || new Date().toISOString()
    });
    records[index] = serialize(next);
    await this.repository.writeRecords(records);
    return this.parse(records[index]);
  }

  parse(record) {
    const parsed = {};
    for (const [key, value] of Object.entries(record)) parsed[key] = jsonFields.has(key) ? parseJson(value) : value;
    return this.createEntity(parsed, { now: parsed.createdAt || new Date().toISOString() });
  }
}

export class SeoDecisionRepository extends OrchestrationRepository {
  constructor({ filePath } = {}) {
    super({
      filePath: filePath || path.join(__dirname, '../../data/seo-decisions.csv'),
      headers: ['id', 'decisionId', 'organizationId', 'projectId', 'title', 'description', 'decisionType', 'status', 'provenance', 'rationale', 'evidenceState', 'actionCandidateIds', 'currentRevision', 'recordVersion', 'createdBy', 'createdAt', 'updatedAt', 'reviewedBy', 'reviewedAt', 'acceptedAt', 'deferredUntil', 'supersededByDecisionId', 'cancellationReason', 'policyReferences', 'metadata'],
      createEntity: createSeoDecision
    });
  }

  async findByProposalFingerprint({ organizationId, projectId, proposalFingerprint }) {
    const decisions = await this.list({ organizationId, projectId });
    return decisions.find((decision) => decision.metadata?.proposalFingerprint === proposalFingerprint && !['rejected', 'cancelled', 'superseded'].includes(decision.status)) || null;
  }
}

export class ActionCandidateRepository extends OrchestrationRepository {
  constructor({ filePath } = {}) {
    super({
      filePath: filePath || path.join(__dirname, '../../data/action-candidates.csv'),
      headers: ['id', 'actionCandidateId', 'organizationId', 'projectId', 'decisionId', 'actionType', 'title', 'description', 'lifecycleState', 'target', 'scope', 'parameters', 'evidenceReferences', 'preconditions', 'riskClassification', 'sideEffectClass', 'freshness', 'verificationPlanId', 'taskId', 'actionVersion', 'recordVersion', 'createdAt', 'updatedAt', 'metadata'],
      createEntity: createActionCandidate
    });
  }

  async findEquivalent({ organizationId, projectId, actionFingerprint }) {
    const actions = await this.list({ organizationId, projectId });
    return actions.find((action) => action.metadata?.actionFingerprint === actionFingerprint && !['cancelled', 'superseded'].includes(action.lifecycleState)) || null;
  }

  async listByDecision(decisionId, filters = {}) {
    return this.list({ ...filters, decisionId });
  }
}

export class ActionDependencyRepository extends OrchestrationRepository {
  constructor({ filePath } = {}) {
    super({
      filePath: filePath || path.join(__dirname, '../../data/action-dependencies.csv'),
      headers: ['id', 'dependencyId', 'organizationId', 'projectId', 'actionCandidateId', 'dependsOnActionCandidateId', 'dependencyClass', 'reason', 'status', 'createdAt'],
      createEntity: createActionDependency
    });
  }
}

export class ActionConflictRepository extends OrchestrationRepository {
  constructor({ filePath } = {}) {
    super({
      filePath: filePath || path.join(__dirname, '../../data/action-conflicts.csv'),
      headers: ['id', 'conflictId', 'organizationId', 'projectId', 'actionCandidateIds', 'conflictType', 'severity', 'reason', 'evidenceReferences', 'status', 'resolution', 'resolvedBy', 'resolvedAt', 'resolutionHistory', 'createdAt', 'updatedAt'],
      createEntity: createActionConflict
    });
  }
}

export class VerificationPlanRepository extends OrchestrationRepository {
  constructor({ filePath } = {}) {
    super({
      filePath: filePath || path.join(__dirname, '../../data/action-verification-plans.csv'),
      headers: ['id', 'verificationPlanId', 'organizationId', 'projectId', 'actionCandidateId', 'actionVersion', 'planVersion', 'verificationType', 'requiredEvidenceTypes', 'observationWindow', 'status', 'createdAt', 'updatedAt', 'metadata'],
      createEntity: createVerificationPlan
    });
  }
}

export class ActionVerificationRepository extends OrchestrationRepository {
  constructor({ filePath } = {}) {
    super({
      filePath: filePath || path.join(__dirname, '../../data/action-verifications.csv'),
      headers: ['id', 'verificationId', 'organizationId', 'projectId', 'actionCandidateId', 'actionVersion', 'verificationPlanId', 'executionRecordId', 'status', 'observations', 'verifiedAt', 'dedupeKey', 'changeQualification', 'createdAt', 'updatedAt', 'metadata'],
      createEntity: createActionVerification
    });
  }

  async findByDedupeKey({ organizationId, projectId, dedupeKey }) {
    const items = await this.list({ organizationId, projectId });
    return items.find((item) => item.dedupeKey === dedupeKey) || null;
  }
}

export class ActionProgressionAssessmentRepository extends OrchestrationRepository {
  constructor({ filePath } = {}) {
    super({
      filePath: filePath || path.join(__dirname, '../../data/action-progression-assessments.csv'),
      headers: ['id', 'assessmentId', 'organizationId', 'projectId', 'actionCandidateId', 'actionVersion', 'progressionAllowed', 'blockers', 'warnings', 'evidenceState', 'preconditionState', 'dependencyState', 'conflictState', 'freshnessState', 'authorityState', 'projectState', 'evaluatedAt', 'policyVersions'],
      createEntity: createProgressionAssessment
    });
  }
}

function serialize(entity) {
  const row = {};
  for (const [key, value] of Object.entries(entity)) {
    row[key] = jsonFields.has(key) ? JSON.stringify(value ?? null) : String(value ?? '');
  }
  return row;
}

function parseJson(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return undefined; }
}

function matches(item, filters = {}) {
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === '') continue;
    if (item[key] !== value) return false;
  }
  return true;
}
