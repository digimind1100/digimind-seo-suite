import { ApiError, API_ERROR_CODES, tenantContextRequired } from '../errors/api-error.js';
import { syncTenantContext } from './request-context.js';

export function resolveTenantContext(tenantContextService) {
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
        throw new ApiError(API_ERROR_CODES.PROJECT_ACCESS_DENIED, 'Project access denied.', { status: 403 });
      }
      throw new ApiError(API_ERROR_CODES.ORGANIZATION_ACCESS_DENIED, 'Organization access denied.', { status: 403 });
    }

    await next();
  };
}
