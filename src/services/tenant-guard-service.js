export class TenantGuardService {
  constructor({ tenantContextService, accessControlService } = {}) { this.tenantContextService = tenantContextService; this.accessControlService = accessControlService; }
  async assertOrganizationAccess(context, organizationId) { if (!context || context.organizationId !== organizationId) throw new Error('Organization access denied.'); return context; }
  async assertProjectAccess(context, projectId) { const resolved = await this.tenantContextService.resolveContext({ userId: context?.userId, organizationId: context?.organizationId, projectId }); return resolved; }
  assertPermission(context, permission) { this.accessControlService.requirePermission(context?.role, permission); return true; }
}
