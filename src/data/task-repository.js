import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createTaskModel, TASK_CATEGORIES, TASK_STATUSES } from '../models/task.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TASK_HEADERS = [
  'id',
  'projectId',
  'workflowId',
  'title',
  'description',
  'category',
  'priority',
  'status',
  'assignedRole',
  'estimatedHours',
  'dueDate',
  'dependencies',
  'sourceAgent',
  'createdAt',
  'updatedAt'
  ,'organizationId'
];

const ALLOWED_TASK_STATUSES = TASK_STATUSES;
const ALLOWED_TASK_CATEGORIES = TASK_CATEGORIES;

export class TaskRepository {
  constructor({ filePath } = {}) {
    const storageFilePath = filePath || path.join(__dirname, '../../data/tasks.csv');
    this.repository = new CsvRepository({
      filePath: storageFilePath,
      headers: TASK_HEADERS
    });
  }

  async createTask(task) {
    const normalized = this.normalizeTask(task);
    const existing = await this.findByProjectAndTitle(normalized.projectId, normalized.title, normalized.workflowId);

    if (existing) {
      throw new Error(`Task already exists for project ${normalized.projectId}: ${normalized.title}`);
    }

    const records = await this.repository.readRecords();
    records.push(this.serializeTask(normalized));
    await this.repository.writeRecords(records);
    return this.parseTask(records[records.length - 1]);
  }

  async create(task) {
    return this.createTask(task);
  }

  async listTasks(filters = {}) {
    const records = await this.repository.readRecords();
    return records.map((record) => this.parseTask(record)).filter((task) => {
      if (filters.organizationId && task.organizationId !== filters.organizationId) return false;
      if (filters.projectId && task.projectId !== filters.projectId) return false;
      if (filters.status && task.status !== filters.status) return false;
      return true;
    });
  }

  async list(filters = {}) {
    return this.listTasks(filters);
  }

  async findById(id) {
    const tasks = await this.listTasks();
    return tasks.find((task) => task.id === id) || null;
  }

  async findByProjectAndTitle(projectId, title) {
    const tasks = await this.listTasks();
    const normalizedTitle = String(title || '').trim().toLowerCase();
    const normalizedProjectId = String(projectId || '').trim();

    return tasks.find((task) => {
      const sameProject = task.projectId === normalizedProjectId;
      const sameTitle = task.title.trim().toLowerCase() === normalizedTitle;
      return sameProject && sameTitle;
    }) || null;
  }

  async updateStatus(id, status) {
    if (!ALLOWED_TASK_STATUSES.includes(status)) {
      throw new Error(`Invalid task status: ${status}`);
    }

    const records = await this.repository.readRecords();
    const target = records.find((record) => record.id === id);

    if (!target) {
      throw new Error(`Task not found: ${id}`);
    }

    target.status = status;
    target.updatedAt = new Date().toISOString();
    await this.repository.writeRecords(records);
    return this.parseTask(target);
  }

  serializeTask(task) {
    return {
      ...task,
      dependencies: Array.isArray(task.dependencies) ? task.dependencies.join('|') : '',
      estimatedHours: String(task.estimatedHours ?? '')
    };
  }

  parseTask(task) {
    return {
      ...task,
      dependencies: this.parseArray(task.dependencies),
      estimatedHours: this.parseNumber(task.estimatedHours),
      category: task.category || '',
      status: task.status || 'pending'
    };
  }

  parseArray(value) {
    if (Array.isArray(value)) {
      return value;
    }

    if (typeof value !== 'string' || value.trim() === '') {
      return [];
    }

    return value.split('|').filter(Boolean);
  }

  parseNumber(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  normalizeTask(task) {
    return createTaskModel(task);
  }
}
