import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECT_HEADERS = [
  'id',
  'organizationName',
  'projectName',
  'domain',
  'websiteUrl',
  'industry',
  'language',
  'targetCountry',
  'competitors',
  'goals',
  'status',
  'createdAt',
  'updatedAt'
  ,'organizationId'
];

const ALLOWED_PROJECT_STATUSES = ['active', 'paused', 'archived'];

export class ProjectRepository {
  constructor({ filePath } = {}) {
    const storageFilePath = filePath || path.join(__dirname, '../../data/projects.csv');
    this.repository = new CsvRepository({
      filePath: storageFilePath,
      headers: PROJECT_HEADERS
    });
  }

  async createProject(project) {
    const normalized = this.normalizeProject(project);
    const existing = await this.findByDomain(normalized.domain);

    if (existing) {
      throw new Error(`Project domain already exists: ${normalized.domain}`);
    }

    const records = await this.repository.readRecords();
    records.push(this.serializeProject(normalized));
    await this.repository.writeRecords(records);
    return this.parseProject(records[records.length - 1]);
  }

  async create(project) {
    return this.createProject(project);
  }

  async listProjects(filters = {}) {
    const records = await this.repository.readRecords();
    return records.map((record) => this.parseProject(record)).filter((project) => {
      if (filters.organizationId && project.organizationId !== filters.organizationId) return false;
      if (filters.projectId && project.id !== filters.projectId) return false;
      if (filters.status && project.status !== filters.status) return false;
      return true;
    });
  }

  async list(filters = {}) {
    return this.listProjects(filters);
  }

  async findByDomain(domain) {
    const projects = await this.listProjects();
    return projects.find((record) => record.domain === domain) || null;
  }

  async findById(id) {
    const projects = await this.listProjects();
    return projects.find((record) => record.id === id) || null;
  }

  async updateProjectStatus(domain, status) {
    if (!ALLOWED_PROJECT_STATUSES.includes(status)) {
      throw new Error(`Invalid project status: ${status}`);
    }

    const records = await this.repository.readRecords();
    const target = records.find((record) => record.domain === domain);

    if (!target) {
      throw new Error(`Project not found: ${domain}`);
    }

    target.status = status;
    target.updatedAt = new Date().toISOString();
    await this.repository.writeRecords(records);
    return this.parseProject(target);
  }

  serializeProject(project) {
    return {
      ...project,
      competitors: Array.isArray(project.competitors) ? project.competitors.join('|') : '',
      goals: this.serializeGoals(project.goals)
    };
  }

  parseProject(project) {
    return {
      ...project,
      competitors: this.parseArray(project.competitors),
      goals: this.parseGoals(project.goals)
    };
  }

  serializeGoals(goals) {
    if (!goals || typeof goals !== 'object' || Array.isArray(goals)) {
      return '';
    }

    return JSON.stringify(goals);
  }

  parseGoals(value) {
    if (!value || typeof value !== 'string' || value.trim() === '') {
      return null;
    }

    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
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

  normalizeProject(project) {
    const now = new Date().toISOString();
    const normalizedDomain = (project.domain || '').trim().toLowerCase();

    if (!normalizedDomain) {
      throw new Error('Project domain is required.');
    }

    return {
      id: project.id || `project-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      organizationName: project.organizationName || '',
      projectName: project.projectName || '',
      domain: normalizedDomain,
      websiteUrl: project.websiteUrl || `https://${normalizedDomain}`,
      industry: project.industry || '',
      language: project.language || '',
      targetCountry: project.targetCountry || '',
      competitors: Array.isArray(project.competitors) ? project.competitors.join('|') : '',
      goals: project.goals && typeof project.goals === 'object' && !Array.isArray(project.goals) ? project.goals : null,
      organizationId: project.organizationId || '',
      status: ALLOWED_PROJECT_STATUSES.includes(project.status) ? project.status : 'active',
      createdAt: project.createdAt || now,
      updatedAt: project.updatedAt || now
    };
  }
}
