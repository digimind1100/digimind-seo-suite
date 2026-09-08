import { randomUUID } from 'node:crypto';

export async function attachRequestContext(req, _res, next) {
  const requestId = req.headers['x-request-id'] || randomUUID();
  req.context = {
    requestId,
    startedAt: new Date().toISOString(),
    ip: req.socket?.remoteAddress || '',
    userAgent: req.headers['user-agent'] || ''
  };
  await next();
}

export function syncTenantContext(req) {
  req.context = {
    ...req.context,
    userId: req.auth?.userId || req.context?.userId || null,
    authProvider: req.auth?.provider || req.context?.authProvider || null,
    organizationId: req.tenantContext?.organizationId || req.context?.organizationId || null,
    projectId: req.tenantContext?.projectId || req.context?.projectId || null,
    role: req.tenantContext?.role || req.context?.role || null,
    permissions: req.tenantContext?.permissions || req.context?.permissions || []
  };
  return req.context;
}
