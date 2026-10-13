import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createOperationalRun } from '../models/operational-run.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const HEADERS = ['id', 'projectId', 'workflowId', 'runType', 'status', 'currentStage', 'startedAt', 'completedAt', 'durationMs', 'stages', 'warnings', 'errors', 'timeline', 'metrics', 'metadata', 'createdAt', 'updatedAt', 'organizationId', 'scopeKey', 'recordVersion'];
const JSON_FIELDS = ['stages', 'warnings', 'errors', 'timeline', 'metrics', 'metadata'];
const LEGACY_ACTIVE_STATUSES = ['pending', 'running', 'waiting_approval'];
const CONTROL_ACTIVE_STATUSES = ['pending', 'running'];

export class OperationalRunRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/operational-runs.csv'), headers: HEADERS });
  }

  async create(run) {
    const normalized = createOperationalRun(run);
    const records = await this.repository.readRecords();
    if (records.some((record) => record.id === normalized.id)) throw new Error(`Operational run already exists: ${normalized.id}`);
    records.push(this.serialize(normalized));
    await this.repository.writeRecords(records);
    return normalized;
  }

  async createOrFindActiveEquivalent(input = {}) {
    const normalized = createOperationalRun(input);
    const activeStatuses = activeStatusesFor(normalized.runType);
    if (!activeStatuses.includes(normalized.status)) {
      return { run: await this.create(normalized), created: true, coalesced: false, atomic: false };
    }
    const existing = await this.findActiveEquivalent({
      organizationId: normalized.organizationId,
      projectId: normalized.projectId,
      runType: normalized.runType,
      scopeKey: normalized.scopeKey
    });
    if (existing) {
      return {
        run: existing,
        created: false,
        coalesced: true,
        atomic: false,
        limitation: 'csv_active_run_coalescing_not_cross_process_atomic'
      };
    }
    return { run: await this.create(normalized), created: true, coalesced: false, atomic: false };
  }

  async findById(idOrScope) {
    const scoped = normalizeScope(idOrScope);
    const id = scoped ? scoped.runId : idOrScope;
    const records = await this.repository.readRecords();
    const record = records.find((candidate) => candidate.id === id);
    if (record && scoped && !matchesScope(this.parse(record), scoped)) return null;
    return record ? this.parse(record) : null;
  }

  async list(filters = {}) {
    const records = await this.repository.readRecords();
    return records.map((record) => this.parse(record)).filter((run) => Object.entries(filters).every(([key, value]) => value == null || value === '' || run[key] === value));
  }

  async update(idOrScope, changes, options = {}) {
    const scoped = normalizeScope(idOrScope);
    const id = scoped ? scoped.runId : idOrScope;
    const patch = scoped ? scoped.changes || changes || {} : changes || {};
    const expectedRecordVersion = scoped ? scoped.expectedRecordVersion : options.expectedRecordVersion;
    const records = await this.repository.readRecords();
    const index = records.findIndex((record) => record.id === id);
    if (index < 0) return null;
    const current = this.parse(records[index]);
    if (scoped && !matchesScope(current, scoped)) return null;
    if (expectedRecordVersion !== undefined && Number(current.recordVersion || 0) !== Number(expectedRecordVersion)) throw new Error('concurrency_conflict');
    const updated = createOperationalRun({
      ...current,
      ...patch,
      id,
      recordVersion: patch.recordVersion ?? Number(current.recordVersion || 1) + 1,
      updatedAt: patch.updatedAt || new Date().toISOString()
    });
    records[index] = this.serialize(updated);
    await this.repository.writeRecords(records);
    return updated;
  }

  async findLatestByProject(projectId) {
    const runs = await this.list({ projectId });
    return runs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null;
  }

  async findActiveEquivalent({ organizationId, projectId, runType, scopeKey = '' } = {}) {
    const statuses = activeStatusesFor(runType);
    const runs = await this.list({ organizationId, projectId, runType });
    return runs.find((run) => run.scopeKey === scopeKey && statuses.includes(run.status)) || null;
  }

  serialize(run) {
    return Object.fromEntries(Object.entries(run).map(([key, value]) => [key, JSON_FIELDS.includes(key) ? JSON.stringify(value ?? (Array.isArray(value) ? [] : {})) : String(value ?? '')]));
  }

  parse(record) {
    const parsed = Object.fromEntries(Object.entries(record).map(([key, value]) => {
      if (!JSON_FIELDS.includes(key)) return [key, value];
      try { return [key, JSON.parse(value || (key === 'metrics' || key === 'metadata' ? '{}' : '[]'))]; } catch { return [key, key === 'metrics' || key === 'metadata' ? {} : []]; }
    }));
    return createOperationalRun(parsed);
  }
}

function normalizeScope(value) {
  if (!value || typeof value !== 'object') return null;
  return {
    organizationId: value.organizationId || '',
    projectId: value.projectId || '',
    runId: value.runId || value.id || '',
    expectedRecordVersion: value.expectedRecordVersion,
    changes: value.changes
  };
}

function matchesScope(run, scope) {
  if (scope.organizationId && run.organizationId !== scope.organizationId) return false;
  if (scope.projectId && run.projectId !== scope.projectId) return false;
  return true;
}

function activeStatusesFor(runType) {
  return runType === 'seo_operations_control' ? CONTROL_ACTIVE_STATUSES : LEGACY_ACTIVE_STATUSES;
}
