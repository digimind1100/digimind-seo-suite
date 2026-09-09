import { ApiError, API_ERROR_CODES, tenantContextRequired } from '../errors/api-error.js';
import { syncTenantContext } from './request-context.js';
import { createAuditEventFromContext } from '../../services/audit-event-factory.js';

export function resolveTenantContext(tenantContextService, auditService = null) {
  return async (req, _res, next) => {
    const organizationId = req.params.organizationId || req.query.organizationId || req.body?.organizationId;
    const projectId = req.params.projectId || req.query.projectId || req.body?.projectId || null;

    if (!req.auth?.userId) {
      throw tenantContextRequired('Verified user identity is required for tenant context.');
    }
    if (!organizationId) {
      throw tenantContextRequired('organizationId is required for tenant context.');
    }

    try {
      req.tenantContext = await tenantContextService.resolveContext({
        userId: req.auth.userId,
        organizationId,
        projectId
      });
      syncTenantContext(req);
    } catch (error) {
      const message = error?.message || '';
      if (message.includes('Project does not belong')) {
        await recordSecurityAudit(auditService, req, {
          action: 'cross_tenant_access_blocked',
          target: { type: 'project', id: projectId || '' },
          metadata: { requestedOrganizationId: organizationId, requestedProjectId: projectId || '' }
        });
        throw new ApiError(API_ERROR_CODES.PROJECT_ACCESS_DENIED, 'Project access denied.', { status: 403 });
      }
      await recordSecurityAudit(auditService, req, {
        action: 'access_denied',
        target: { type: 'organization', id: organizationId || '' },
        metadata: { requestedOrganizationId: organizationId || '', reason: message }
      });
      throw new ApiError(API_ERROR_CODES.ORGANIZATION_ACCESS_DENIED, 'Organization access denied.', { status: 403 });
    }

    await next();
  };
}

async function recordSecurityAudit(auditService, req, event) {
  if (!auditService) return;
  try {
    await auditService.record(createAuditEventFromContext({
      context: {
        ...(req.context || {}),
        userId: req.auth?.userId || req.context?.userId || '',
        organizationId: req.params.organizationId || req.context?.organizationId || '',
        projectId: req.params.projectId || req.context?.projectId || ''
      },
      action: event.action,
      category: 'security',
      target: event.target,
      outcome: 'blocked',
      summary: event.action === 'cross_tenant_access_blocked' ? 'Cross-tenant access blocked' : 'Access denied',
      metadata: event.metadata || {}
    }));
  } catch (error) {
    console.warn(`Audit warning: ${error.message}`);
  }
}
