import { accessDenied, tenantContextRequired } from '../errors/api-error.js';

export function requirePermission(permission, accessControlService) {
  return async (req, _res, next) => {
    if (!req.tenantContext?.role) {
      throw tenantContextRequired();
    }

    if (!accessControlService.hasPermission(req.tenantContext.role, permission)) {
      throw accessDenied(`Permission required: ${permission}.`, { permission });
    }

    await next();
  };
}
