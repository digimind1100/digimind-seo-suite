export class TenantScopeService {
  constructor({ projectService, repository } = {}) { this.projectService = projectService; this.repository = repository; }
  async list(filters = {}) {
    if (!filters.organizationId) throw new Error('organizationId is required for scoped listing.');
    return this.repository.list(filters);
  }
  async findProject(projectId, organizationId) {
    const project = await this.projectService.findProjectById(projectId);
    if (!project || project.organizationId !== organizationId) throw new Error('Project does not belong to the organization.');
    return project;
  }
}
