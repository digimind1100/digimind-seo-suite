import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createExecutionRecordModel } from '../models/execution-record.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXECUTION_HEADERS = [
  'id',
  'projectId',
  'taskId',
  'workflowId',
  'workerName',
  'taskCategory',
  'attemptNumber',
  'executionStatus',
  'workerStatus',
  'startedAt',
  'completedAt',
  'durationMs',
  'approvalRequired',
  'approvalStatus',
  'resultSummary',
  'resultData',
  'reason',
  'errorMessage',
  'retryable',
  'retryCount',
  'createdAt',
  'updatedAt'
  ,'organizationId'
];

export class ExecutionRepository {
  constructor({ filePath } = {}) {
    const storageFilePath = filePath || path.join(__dirname, '../../data/execution-records.csv');
    this.repository = new CsvRepository({ filePath: storageFilePath, headers: EXECUTION_HEADERS });
  }

  async create(record) {
    const normalized = createExecutionRecordModel(record);
    const rows = await this.repository.readRecords();
    rows.push(this.serializeRecord(normalized));
    await this.repository.writeRecords(rows);
    return this.parseRecord(rows[rows.length - 1]);
  }

  async findById(id) {
    const records = await this.list();
    return records.find((record) => record.id === id) || null;
  }

  async findByTaskId(taskId) {
    const records = await this.list();
    return records.filter((record) => record.taskId === taskId);
  }

  async list(filters = {}) {
    const records = await this.repository.readRecords();
    return records
      .map((record) => this.parseRecord(record))
      .filter((record) => {
        if (filters.organizationId && record.organizationId !== filters.organizationId) return false;
        if (filters.projectId && record.projectId !== filters.projectId) return false;
        if (filters.taskId && record.taskId !== filters.taskId) return false;
        if (filters.workerName && record.workerName !== filters.workerName) return false;
        if (filters.executionStatus && record.executionStatus !== filters.executionStatus) return false;
        if (filters.taskCategory && record.taskCategory !== filters.taskCategory) return false;
        return true;
      });
  }

  async update(id, changes) {
    const records = await this.repository.readRecords();
    const targetIndex = records.findIndex((record) => record.id === id);
    if (targetIndex === -1) {
      return null;
    }

    const current = this.parseRecord(records[targetIndex]);
    const updated = this.parseRecord({
      ...current,
      ...changes,
      updatedAt: new Date().toISOString()
    });

    records[targetIndex] = this.serializeRecord(updated);
    await this.repository.writeRecords(records);
    return updated;
  }

  serializeRecord(record) {
    return {
      ...record,
      workerName: record.workerName ?? '',
      resultData: typeof record.resultData === 'object' ? JSON.stringify(record.resultData || {}) : '{}',
      durationMs: String(record.durationMs ?? ''),
      attemptNumber: String(record.attemptNumber ?? 0),
      approvalRequired: String(Boolean(record.approvalRequired)),
      retryable: String(Boolean(record.retryable)),
      retryCount: String(record.retryCount ?? 0)
    };
  }

  parseRecord(record) {
    const parsed = createExecutionRecordModel({
      ...record,
      attemptNumber: record.attemptNumber,
      durationMs: record.durationMs,
      approvalRequired: record.approvalRequired === 'true' || record.approvalRequired === true,
      retryable: record.retryable === 'true' || record.retryable === true,
      retryCount: record.retryCount,
      resultData: this.safeJsonParse(record.resultData)
    });

    return parsed;
  }

  safeJsonParse(value) {
    if (typeof value !== 'string' || value.trim() === '') {
      return {};
    }

    try {
      return JSON.parse(value);
    } catch {
      return { raw: value };
    }
  }
}
