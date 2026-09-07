import { ProjectRepository } from '../data/project-repository.js';
import { SeoGoalsService } from './seo-goals-service.js';

const ALLOWED_PROJECT_STATUSES = ['active', 'paused', 'archived'];
const DEFAULT_STATUS = 'active';

function normalizeDomain(domain) {
  if (typeof domain !== 'string' || domain.trim() === '') {
    return '';
  }

  return domain.trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0];
}

function normalizeUrl(url) {
  if (typeof url !== 'string' || url.trim() === '') {
    return '';
  }

  const trimmed = url.trim();

  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol;
    const hostname = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname;
    const search = parsed.search;
    return `${protocol}//${hostname}${pathname}${search}`;
  } catch {
    return trimmed.toLowerCase();
  }
}

export class ProjectService {
  constructor({ repository, seoGoalsService, requireOrganizationId = false } = {}) {
    this.repository = repository || new ProjectRepository();
    this.seoGoalsService = seoGoalsService || new SeoGoalsService();
    this.requireOrganizationId = requireOrganizationId;
  }

  validateProjectData(project) {
    if (!project || typeof project !== 'object' || Array.isArray(project)) {
      throw new Error('Project data must be an object.');
    }

    const requiredFields = ['organizationName', 'projectName', 'domain', 'websiteUrl', 'industry', 'language', 'targetCountry'];
    const missing = requiredFields.filter((field) => {
      const value = project[field];
      return typeof value !== 'string' || value.trim() === '';
    });

    if (missing.length > 0) {
      throw new Error(`Missing required fields: ${missing.join(', ')}`);
    }
    if ((this.requireOrganizationId || project.organizationId !== undefined) && (!project.organizationId || !String(project.organizationId).trim())) {
      throw new Error('organizationId is required for organization-aware projects.');
    }

    return true;
  }

  normalizeProject(project) {
    this.validateProjectData(project);

    const now = new Date().toISOString();
    const domain = normalizeDomain(project.domain);
    const websiteUrl = normalizeUrl(project.websiteUrl);
    const status = project.status && ALLOWED_PROJECT_STATUSES.includes(project.status) ? project.status : DEFAULT_STATUS;
    const hasSeoGoals = Object.prototype.hasOwnProperty.call(project, 'seoGoals');
    const suppliedGoals = hasSeoGoals ? project.seoGoals : project.goals;
    const goals = suppliedGoals == null
      ? null
      : hasSeoGoals
        ? this.seoGoalsService.normalizeGoals(suppliedGoals)
        : Array.isArray(suppliedGoals)
          ? suppliedGoals
          : this.seoGoalsService.normalizeGoals(suppliedGoals);

    return {
      ...project,
      id: project.id || `project-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      organizationName: project.organizationName.trim(),
      projectName: project.projectName.trim(),
      domain,
      websiteUrl,
      industry: project.industry.trim(),
      language: project.language.trim(),
      targetCountry: project.targetCountry.trim(),
      competitors: Array.isArray(project.competitors) ? project.competitors.filter(Boolean) : [],
      organizationId: project.organizationId ? String(project.organizationId).trim() : '',
      goals,
      status,
      createdAt: project.createdAt || now,
      updatedAt: project.updatedAt || now
    };
  }

  async createProject(project) {
    const normalized = this.normalizeProject(project);
    const duplicate = await this.repository.findByDomain(normalized.domain);

    if (duplicate) {
      throw new Error(`Duplicate project domain: ${normalized.domain}`);
    }

    const created = await this.repository.createProject(normalized);
    return {
      success: true,
      project: created
    };
  }

  async listProjects(filters = {}) {
    const projects = await this.repository.listProjects(filters);
    return {
      success: true,
      count: projects.length,
      projects
    };
  }

  async findProjectByDomain(domain) {
    const normalizedDomain = normalizeDomain(domain);
    return this.repository.findByDomain(normalizedDomain);
  }

  async findProjectById(id) {
    if (typeof id !== 'string' || id.trim() === '') {
      return null;
    }

    const projects = await this.repository.listProjects();
    return projects.find((project) => project.id === id) || null;
  }

  async findProjectByIdScoped(id, organizationId) {
    const project = await this.findProjectById(id);
    if (!project || project.organizationId !== organizationId) return null;
    return project;
  }

  async createOrganizationProject(project) {
    const service = new ProjectService({ repository: this.repository, seoGoalsService: this.seoGoalsService, requireOrganizationId: true });
    return service.createProject(project);
  }

  async updateProjectStatus(domain, status) {
    if (!ALLOWED_PROJECT_STATUSES.includes(status)) {
      throw new Error(`Invalid project status: ${status}`);
    }

    const normalizedDomain = normalizeDomain(domain);
    const updated = await this.repository.updateProjectStatus(normalizedDomain, status);

    return {
      success: true,
      project: updated
    };
  }
}
