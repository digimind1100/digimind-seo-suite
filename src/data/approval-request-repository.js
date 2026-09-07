import { CsvRepository } from './csv-repository.js';

const APPROVAL_HEADERS = [
  'id',
  'projectId',
  'actionType',
  'requestedByRole',
  'requiredPermission',
  'title',
  'description',
  'payload',
  'status',
  'decisionBy',
  'decisionNote',
  'createdAt',
  'updatedAt'
  ,'organizationId'
];

export class ApprovalRequestRepository {
  constructor({ filePath = 'data/approval-requests.csv' } = {}) {
    this.repository = new CsvRepository({ filePath, headers: APPROVAL_HEADERS });
  }

  async create(request) {
    await this.repository.ensureFile();
    const records = await this.repository.readRecords();
    records.push(request);
    await this.repository.writeRecords(records);
    return request;
  }

  async list(filters = {}) {
    const records = await this.repository.readRecords();
    return records.map((record) => ({
      ...record,
      payload: this.parsePayload(record.payload)
    })).filter((request) => {
      if (filters.organizationId && request.organizationId !== filters.organizationId) return false;
      if (filters.projectId && request.projectId !== filters.projectId) return false;
      if (filters.status && request.status !== filters.status) return false;
      if (filters.taskId && request.payload?.taskId !== filters.taskId) return false;
      return true;
    });
  }

  async findById(id) {
    const records = await this.list();
    return records.find((record) => record.id === id) || null;
  }

  async update(id, updates) {
    const records = await this.repository.readRecords();
    const foundIndex = records.findIndex((record) => record.id === id);

    if (foundIndex === -1) {
      return null;
    }

    const updated = {
      ...records[foundIndex],
      ...updates,
      payload: Object.prototype.hasOwnProperty.call(updates, 'payload')
        ? (typeof updates.payload === 'string' ? updates.payload : JSON.stringify(updates.payload || {}))
        : records[foundIndex].payload
    };

    records[foundIndex] = updated;
    await this.repository.writeRecords(records);

    return updated;
  }

  parsePayload(payload) {
    if (typeof payload !== 'string' || payload.trim() === '') {
      return {};
    }

    try {
      return JSON.parse(payload);
    } catch {
      return { raw: payload };
    }
  }
}
