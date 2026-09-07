export class TenantContextService {
  constructor({ organizationRepository, membershipRepository, projectService, accessControlService } = {}) { this.organizationRepository = organizationRepository; this.membershipRepository = membershipRepository; this.projectService = projectService; this.accessControlService = accessControlService; }
  async resolveContext({ userId, organizationId, projectId } = {}) {
    if (!userId || !organizationId) throw new Error('userId and organizationId are required.');
    const organization = await this.organizationRepository.findById(organizationId);
    if (!organization || organization.status !== 'active') throw new Error('Organization is unavailable.');
    const membership = await this.membershipRepository.findByOrganizationAndUser(organizationId, userId);
    if (!membership || membership.status !== 'active') throw new Error('Active organization membership is required.');
    let project = null;
    if (projectId) {
      project = await this.projectService.findProjectById(projectId);
      if (!project || project.organizationId !== organizationId) throw new Error('Project does not belong to the organization.');
    }
    return { userId, organizationId, projectId: project?.id || projectId || null, role: membership.role, permissions: this.accessControlService.listPermissions(membership.role), organization, project };
  }
}
