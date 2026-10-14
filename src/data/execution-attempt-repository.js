import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import {
  ACTIVE_EXECUTION_ATTEMPT_STATES,
  TERMINAL_EXECUTION_ATTEMPT_STATES,
  assertExecutionAttemptIdentityStable,
  canTransitionExecutionAttempt,
  createExecutionAttempt,
  isTerminalExecutionAttempt,
  normalizeEvidenceRefs,
  validateTerminalExecutionAttemptEvidence
} from '../models/execution-attempt.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HEADERS = [
  'attemptId',
  'logicalOperationId',
  'organizationId',
  'projectId',
  'taskId',
  'jobId',
  'operationType',
  'providerId',
  'providerRequestId',
  'idempotencyKey',
  'claimId',
  'claimedBy',
  'leaseExpiresAt',
  'fencingToken',
  'attemptVersion',
  'dispatchStartedAt',
  'providerAcceptedAt',
  'providerCompletedAt',
  'state',
  'evidenceRefs',
  'createdAt',
  'updatedAt'
];

export class ExecutionAttemptRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({
      filePath: filePath || path.join(__dirname, '../../data/execution-attempts.csv'),
      headers: HEADERS
    });
  }

  async create(input) {
    const attempt = createExecutionAttempt(input);
    const rows = await this.repository.readRecords();
    if (rows.some((row) => row.attemptId === attempt.attemptId)) throw new Error(`Execution attempt already exists: ${attempt.attemptId}`);
    if (ACTIVE_EXECUTION_ATTEMPT_STATES.includes(attempt.state) && rows.map((row) => this.parse(row)).some((candidate) => sameLogicalOperation(candidate, attempt) && !isTerminalExecutionAttempt(candidate))) {
      throw new Error('active_execution_attempt_exists');
    }
    rows.push(this.serialize(attempt));
    await this.repository.writeRecords(rows);
    return attempt;
  }

  async findById(scope = {}) {
    const normalized = normalizeScope(scope);
    if (!normalized.attemptId || !normalized.organizationId || !normalized.projectId) throw new Error('execution_attempt_scope_required');
    const rows = await this.repository.readRecords();
    const record = rows.map((row) => this.parse(row)).find((attempt) => (
      attempt.attemptId === normalized.attemptId
      && attempt.organizationId === normalized.organizationId
      && attempt.projectId === normalized.projectId
    ));
    return record || null;
  }

  async listByLogicalOperation(scope = {}) {
    const normalized = normalizeScope(scope);
    if (!normalized.logicalOperationId || !normalized.organizationId || !normalized.projectId) throw new Error('execution_attempt_logical_scope_required');
    return (await this.list({
      organizationId: normalized.organizationId,
      projectId: normalized.projectId,
      logicalOperationId: normalized.logicalOperationId
    })).sort(compareChronological);
  }

  async findActiveAttempt(scope = {}) {
    const attempts = await this.listByLogicalOperation(scope);
    return attempts.find((attempt) => !isTerminalExecutionAttempt(attempt)) || null;
  }

  async list(filters = {}) {
    const rows = await this.repository.readRecords();
    return rows.map((row) => this.parse(row)).filter((attempt) => matchesFilters(attempt, filters));
  }

  async updateState(scope = {}, { state, evidenceRefs = undefined, patch = {} } = {}) {
    const current = await this.findById(scope);
    if (!current) return null;
    if (isTerminalExecutionAttempt(current)) throw new Error('terminal_execution_attempt_immutable');
    if (!canTransitionExecutionAttempt(current.state, state)) throw new Error(`invalid_execution_attempt_transition: ${current.state} -> ${state}`);
    if (TERMINAL_EXECUTION_ATTEMPT_STATES.includes(state) && evidenceRefs === undefined) throw new Error(`terminal_execution_attempt_evidence_required: ${state}`);
    const candidate = {
      ...current,
      ...patch,
      state,
      evidenceRefs: evidenceRefs === undefined ? current.evidenceRefs : normalizeEvidenceRefs(evidenceRefs),
      attemptVersion: Number(current.attemptVersion || 1) + 1
    };
    assertExecutionAttemptIdentityStable(current, candidate);
    return this.updateScoped(scope, candidate, { expectedAttemptVersion: scope.expectedAttemptVersion });
  }

  async updateEvidence(scope = {}, evidenceRefs = []) {
    const current = await this.findById(scope);
    if (!current) return null;
    if (isTerminalExecutionAttempt(current)) throw new Error('terminal_execution_attempt_immutable');
    return this.updateScoped(scope, {
      evidenceRefs: mergeEvidenceRefs(current.evidenceRefs, evidenceRefs),
      attemptVersion: Number(current.attemptVersion || 1) + 1
    }, { expectedAttemptVersion: scope.expectedAttemptVersion });
  }

  async acquireClaim(scope = {}, claim = {}) {
    const current = await this.findActiveAttempt(scope);
    if (!current) return null;
    const now = claim.claimedAt || new Date().toISOString();
    assertValidClaimRequest(claim, now);
    const rows = await this.repository.readRecords();
    if (rows.map((row) => this.parse(row)).some((attempt) => attempt.claimId === claim.claimId && attempt.attemptId !== current.attemptId)) throw new Error('execution_attempt_claim_id_conflict');
    if (current.claimId && current.leaseExpiresAt && new Date(current.leaseExpiresAt) > new Date(now)) return null;
    return this.updateScoped(current, {
      claimId: claim.claimId,
      claimedBy: claim.claimedBy,
      leaseExpiresAt: claim.leaseExpiresAt,
      fencingToken: Number(current.fencingToken || 0) + 1,
      attemptVersion: Number(current.attemptVersion || 1) + 1
    }, { expectedAttemptVersion: current.attemptVersion });
  }

  async heartbeat(scope = {}, claim = {}) {
    const current = await this.findById(scope);
    const now = claim.heartbeatAt || claim.claimedAt || new Date().toISOString();
    assertValidClaimRequest(claim, now);
    if (!Number.isFinite(Number(claim.fencingToken))) throw new Error('execution_attempt_fencing_token_required');
    if (!current || current.claimId !== claim.claimId || current.claimedBy !== claim.claimedBy || Number(current.fencingToken) !== Number(claim.fencingToken) || new Date(current.leaseExpiresAt || 0) <= new Date(now) || isTerminalExecutionAttempt(current)) return null;
    return this.updateScoped(current, {
      leaseExpiresAt: claim.leaseExpiresAt,
      attemptVersion: Number(current.attemptVersion || 1) + 1
    }, { expectedAttemptVersion: current.attemptVersion });
  }

  async releaseClaim(scope = {}, claim = {}) {
    const current = await this.findById(scope);
    if (!claim.claimId || !claim.claimedBy || !Number.isFinite(Number(claim.fencingToken))) throw new Error('execution_attempt_claim_credentials_required');
    if (!current || isTerminalExecutionAttempt(current) || current.claimId !== claim.claimId || current.claimedBy !== claim.claimedBy || Number(current.fencingToken) !== Number(claim.fencingToken)) return null;
    return this.updateScoped(current, {
      claimId: null,
      claimedBy: null,
      leaseExpiresAt: null,
      attemptVersion: Number(current.attemptVersion || 1) + 1
    }, { expectedAttemptVersion: current.attemptVersion });
  }

  async updateScoped(scope = {}, changes = {}, { expectedAttemptVersion } = {}) {
    const normalized = normalizeScope(scope);
    if (!normalized.attemptId || !normalized.organizationId || !normalized.projectId) throw new Error('execution_attempt_scope_required');
    const rows = await this.repository.readRecords();
    const index = rows.findIndex((row) => row.attemptId === normalized.attemptId);
    if (index < 0) return null;
    const current = this.parse(rows[index]);
    if (current.organizationId !== normalized.organizationId || current.projectId !== normalized.projectId) return null;
    if (isTerminalExecutionAttempt(current)) throw new Error('terminal_execution_attempt_immutable');
    if (expectedAttemptVersion !== undefined && Number(current.attemptVersion) !== Number(expectedAttemptVersion)) throw new Error('concurrency_conflict');
    const updated = createExecutionAttempt({ ...current, ...changes, updatedAt: changes.updatedAt || new Date().toISOString() });
    assertExecutionAttemptIdentityStable(current, updated);
    if (!canTransitionExecutionAttempt(current.state, updated.state)) throw new Error(`invalid_execution_attempt_transition: ${current.state} -> ${updated.state}`);
    if (isTerminalExecutionAttempt(updated)) {
      validateTerminalExecutionAttemptEvidence(updated, updated.state, updated.evidenceRefs);
      if (!scope.claimId || !scope.claimedBy || !Number.isFinite(Number(scope.fencingToken))) throw new Error('execution_attempt_claim_credentials_required');
      const now = scope.finalizedAt || new Date().toISOString();
      if (current.claimId !== scope.claimId || current.claimedBy !== scope.claimedBy || Number(current.fencingToken) !== Number(scope.fencingToken) || new Date(current.leaseExpiresAt || 0) <= new Date(now)) return null;
    }
    rows[index] = this.serialize(updated);
    await this.repository.writeRecords(rows);
    return updated;
  }

  serialize(attempt) {
    return Object.fromEntries(Object.entries(attempt).map(([key, value]) => [
      key,
      key === 'evidenceRefs' ? JSON.stringify(value || []) : String(value ?? '')
    ]));
  }

  parse(row) {
    return createExecutionAttempt({
      ...row,
      taskId: row.taskId || null,
      jobId: row.jobId || null,
      providerId: row.providerId || null,
      providerRequestId: row.providerRequestId || null,
      claimId: row.claimId || null,
      claimedBy: row.claimedBy || null,
      leaseExpiresAt: row.leaseExpiresAt || null,
      fencingToken: row.fencingToken,
      attemptVersion: row.attemptVersion,
      dispatchStartedAt: row.dispatchStartedAt || null,
      providerAcceptedAt: row.providerAcceptedAt || null,
      providerCompletedAt: row.providerCompletedAt || null,
      evidenceRefs: safeJson(row.evidenceRefs, [])
    }, { now: row.createdAt || new Date().toISOString() });
  }
}

export function matchesFilters(attempt, filters = {}) {
  for (const field of ['attemptId', 'logicalOperationId', 'organizationId', 'projectId', 'taskId', 'jobId', 'operationType', 'providerId', 'providerRequestId', 'idempotencyKey', 'claimId', 'claimedBy', 'state']) {
    if (filters[field] && attempt[field] !== filters[field]) return false;
  }
  return true;
}

function normalizeScope(scope = {}) {
  return {
    attemptId: scope.attemptId || scope.id || '',
    logicalOperationId: scope.logicalOperationId || '',
    organizationId: scope.organizationId || '',
    projectId: scope.projectId || '',
    expectedAttemptVersion: scope.expectedAttemptVersion
  };
}

function sameLogicalOperation(left, right) {
  return left.organizationId === right.organizationId
    && left.projectId === right.projectId
    && left.logicalOperationId === right.logicalOperationId;
}

function compareChronological(left, right) {
  return new Date(left.createdAt) - new Date(right.createdAt) || left.attemptId.localeCompare(right.attemptId);
}

function mergeEvidenceRefs(existing = [], incoming = []) {
  const byKey = new Map();
  for (const ref of [...normalizeEvidenceRefs(existing), ...normalizeEvidenceRefs(incoming)]) {
    byKey.set(`${ref.evidenceType}:${ref.evidenceId}:${ref.providerId || ''}`, ref);
  }
  return [...byKey.values()];
}

function assertValidClaimRequest(claim = {}, now = new Date().toISOString()) {
  if (!claim.claimId || !claim.claimedBy) throw new Error('execution_attempt_claim_credentials_required');
  if (!claim.leaseExpiresAt || new Date(claim.leaseExpiresAt) <= new Date(now)) throw new Error('execution_attempt_lease_must_be_future');
}

function safeJson(value, fallback) {
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}
