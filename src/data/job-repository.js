import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createJobModel, inspectJobClaim, isTerminalJob, validateJob } from '../models/job.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const JOB_HEADERS = [
  'id',
  'organizationId',
  'projectId',
  'jobType',
  'jobName',
  'payload',
  'status',
  'priority',
  'scheduledFor',
  'availableAt',
  'startedAt',
  'completedAt',
  'failedAt',
  'cancelledAt',
  'attemptNumber',
  'maxAttempts',
  'retryPolicy',
  'idempotencyKey',
  'ownership',
  'source',
  'createdByUserId',
  'workflowId',
  'runId',
  'taskId',
  'lastError',
  'claim',
  'metadata',
  'createdAt',
  'updatedAt',
  // Append-only column: old CSV rows have no value and retain legacy scope semantics.
  'scopeType'
];

export class JobRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({
      filePath: filePath || path.join(__dirname, '../../data/jobs.csv'),
      headers: JOB_HEADERS
    });
  }

  async create(job) {
    const normalized = createJobModel(job, { now: job.createdAt || new Date().toISOString() });
    validateJob(normalized);
    const duplicate = await this.findActiveEquivalent(normalized);
    if (duplicate) throw new Error(`Duplicate active job for idempotency key: ${normalized.idempotencyKey}`);
    const rows = await this.repository.readRecords();
    if (rows.some((row) => row.id === normalized.id)) throw new Error(`Job already exists: ${normalized.id}`);
    rows.push(this.serialize(normalized));
    await this.repository.writeRecords(rows);
    return this.parse(rows[rows.length - 1]);
  }

  async findById(id) {
    const jobs = await this.list();
    return jobs.find((job) => job.id === id) || null;
  }

  async list(filters = {}) {
    const rows = await this.repository.readRecords();
    return rows.map((row) => this.parse(row)).filter((job) => matchesFilters(job, filters)).sort(compareChronological);
  }

  async count(filters = {}) {
    return (await this.list(filters)).length;
  }

  async updateStatus(id, expectedCurrentStatus, newStatus, patch = {}) {
    const rows = await this.repository.readRecords();
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) return null;
    const current = this.parse(rows[index]);
    assertLegacyClaimMutation(current.claim);
    if (patch.claim !== undefined) assertLegacyClaimMutation(patch.claim);
    if (expectedCurrentStatus && current.status !== expectedCurrentStatus) return null;
    const updated = createJobModel({ ...current, ...patch, status: newStatus, updatedAt: patch.updatedAt || new Date().toISOString() });
    validateJob(updated);
    rows[index] = this.serialize(updated);
    await this.repository.writeRecords(rows);
    return updated;
  }

  async claimJob(id, claim) {
    assertLegacyClaimMutation(claim);
    const rows = await this.repository.readRecords();
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) return null;
    const current = this.parse(rows[index]);
    const now = claim.claimedAt || new Date().toISOString();
    assertLegacyClaimMutation(current.claim);
    if (isTerminalJob(current) || !['ready', 'running'].includes(current.status)) return null;
    if (current.claim?.claimedBy && new Date(current.claim.claimExpiresAt) > new Date(now) && current.claim.claimedBy !== claim.claimedBy) return null;
    const updated = createJobModel({
      ...current,
      status: 'running',
      startedAt: current.startedAt || now,
      attemptNumber: Number(current.attemptNumber || 0) + 1,
      claim,
      updatedAt: now
    });
    rows[index] = this.serialize(updated);
    await this.repository.writeRecords(rows);
    return updated;
  }

  async releaseClaim(id, claim = {}) {
    const rows = await this.repository.readRecords();
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) return null;
    const current = this.parse(rows[index]);
    assertLegacyClaimMutation(current.claim);
    if (claim.claimedBy && current.claim?.claimedBy && current.claim.claimedBy !== claim.claimedBy) return null;
    const updated = createJobModel({ ...current, claim: null, updatedAt: claim.releasedAt || new Date().toISOString() });
    rows[index] = this.serialize(updated);
    await this.repository.writeRecords(rows);
    return updated;
  }

  async findReadyJobs(filters = {}) {
    const now = new Date(filters.now || new Date()).toISOString();
    return (await this.list({ ...filters, status: 'ready' })).filter((job) => !job.availableAt || new Date(job.availableAt) <= new Date(now));
  }

  async findDueScheduledJobs(filters = {}) {
    const now = new Date(filters.now || new Date()).toISOString();
    const jobs = await this.list(filters);
    return jobs.filter((job) => {
      if (isTerminalJob(job)) return false;
      if (job.status === 'scheduled') return job.scheduledFor && new Date(job.scheduledFor) <= new Date(now);
      if (job.status === 'waiting_retry') return job.availableAt && new Date(job.availableAt) <= new Date(now);
      return false;
    });
  }

  async findActiveEquivalent(job) {
    if (!job.idempotencyKey) return null;
    const matches = await this.list({
      organizationId: job.organizationId,
      projectId: job.projectId,
      jobType: job.jobType,
      idempotencyKey: job.idempotencyKey
    });
    return matches.find((candidate) => !isTerminalJob(candidate)) || null;
  }

  serialize(job) {
    return {
      ...job,
      payload: JSON.stringify(job.payload || {}),
      retryPolicy: JSON.stringify(job.retryPolicy || {}),
      ownership: JSON.stringify(job.ownership || {}),
      lastError: JSON.stringify(job.lastError || {}),
      claim: JSON.stringify(job.claim || null),
      metadata: JSON.stringify(job.metadata || {}),
      scheduledFor: job.scheduledFor || '',
      availableAt: job.availableAt || '',
      startedAt: job.startedAt || '',
      completedAt: job.completedAt || '',
      failedAt: job.failedAt || '',
      cancelledAt: job.cancelledAt || '',
      attemptNumber: String(job.attemptNumber || 0),
      maxAttempts: String(job.maxAttempts || 1)
    };
  }

  parse(row) {
    return createJobModel({
      ...row,
      payload: parseJson(row.payload, {}),
      retryPolicy: parseJson(row.retryPolicy, {}),
      ownership: parseJson(row.ownership, {}),
      lastError: parseJson(row.lastError, {}),
      claim: parseClaim(row.claim),
      metadata: parseJson(row.metadata, {}),
      scheduledFor: row.scheduledFor || null,
      availableAt: row.availableAt || null,
      startedAt: row.startedAt || null,
      completedAt: row.completedAt || null,
      failedAt: row.failedAt || null,
      cancelledAt: row.cancelledAt || null
    }, { now: row.createdAt || new Date().toISOString() });
  }
}

// C2-A can round-trip the future schema, but must not run it through legacy writes.
function assertLegacyClaimMutation(claim) {
  if (['fenced', 'released'].includes(inspectJobClaim(claim).kind)) throw new Error('job_fenced_runtime_not_implemented');
}

function parseClaim(value) {
  if (value === undefined || value === null || value === '') return null;
  try { return JSON.parse(value); } catch { throw new Error('job_claim_credentials_invalid'); }
}

export function matchesFilters(job, filters = {}) {
  for (const field of ['organizationId', 'projectId', 'jobType', 'status', 'priority', 'idempotencyKey', 'workflowId', 'runId', 'taskId', 'createdByUserId']) {
    if (filters[field] && job[field] !== filters[field]) return false;
  }
  if (filters.dateFrom && new Date(job.createdAt) < new Date(filters.dateFrom)) return false;
  if (filters.dateTo && new Date(job.createdAt) > new Date(filters.dateTo)) return false;
  return true;
}

export function compareChronological(left, right) {
  return new Date(left.createdAt) - new Date(right.createdAt) || left.id.localeCompare(right.id);
}

function parseJson(value, fallback) {
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}
