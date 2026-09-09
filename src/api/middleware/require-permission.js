import { accessDenied, tenantContextRequired } from '../errors/api-error.js';
import { createAuditEventFromContext } from '../../services/audit-event-factory.js';

export function requirePermission(permission, accessControlService, auditService = null) {
  return async (req, _res, next) => {
    if (!req.tenantContext?.role) {
      throw tenantContextRequired();
    }

    if (!accessControlService.hasPermission(req.tenantContext.role, permission)) {
      await recordPermissionDenied(auditService, req, permission);
      throw accessDenied(`Permission required: ${permission}.`, { permission });
    }

    await next();
  };
}

async function recordPermissionDenied(auditService, req, permission) {
  if (!auditService) return;
  try {
    await auditService.record(createAuditEventFromContext({
      context: req.tenantContext || req.context || {},
      action: 'permission_denied',
      category: 'security',
      target: { type: req.params.projectId ? 'project' : 'organization', id: req.params.projectId || req.params.organizationId || '' },
      outcome: 'denied',
      summary: 'Permission denied',
      metadata: { permission }
    }));
  } catch (error) {
    console.warn(`Audit warning: ${error.message}`);
  }
}
