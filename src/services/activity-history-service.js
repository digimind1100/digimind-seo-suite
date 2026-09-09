import { AuditService } from './audit-service.js';

export class ActivityHistoryService {
  constructor({ auditService, projectService } = {}) {
    this.auditService = auditService || new AuditService();
    this.projectService = projectService || null;
  }

  async listOrganizationActivity(organizationId, filters = {}) {
    return this.auditService.list({ ...filters, organizationId });
  }

  async listProjectActivity(projectId, filters = {}) {
    if (filters.organizationId && this.projectService) {
      const project = await this.projectService.findProjectById(projectId);
      if (!project || project.organizationId !== filters.organizationId) {
        return { success: true, events: [], count: 0, limit: filters.limit || 25, offset: filters.offset || 0 };
      }
    }
    return this.auditService.list({ ...filters, projectId });
  }

  async listUserActivity(userId, filters = {}) {
    return this.auditService.list({ ...filters, actorUserId: userId });
  }

  async listTargetActivity(targetType, targetId, filters = {}) {
    return this.auditService.list({ ...filters, targetType, targetId });
  }

  async getRecentActivity(context = {}, limit = 25) {
    return this.auditService.list({
      organizationId: context.organizationId,
      projectId: context.projectId,
      actorUserId: context.userId,
      limit,
      offset: 0
    });
  }
}
