import { authenticationRequired } from '../errors/api-error.js';
import { syncTenantContext } from './request-context.js';
import { createAuditEventFromContext } from '../../services/audit-event-factory.js';

export function authenticateRequest(authenticationProvider, auditService = null) {
  return async (req, _res, next) => {
    if (!authenticationProvider?.isAvailable()) {
      await recordAuthAudit(auditService, req, {
        action: 'authentication_failed',
        outcome: 'failure',
        summary: 'Authentication provider unavailable',
        metadata: { reason: 'provider_unavailable' }
      });
      throw authenticationRequired('Authentication provider is unavailable.');
    }

    const result = await authenticationProvider.authenticate(req);
    if (!result.authenticated) {
      await recordAuthAudit(auditService, req, {
        action: result.reason === 'unknown_user' ? 'unknown_external_identity' : result.reason === 'disabled_user' ? 'disabled_user_authentication_attempt' : 'authentication_failed',
        outcome: 'failure',
        summary: 'Authentication failed',
        metadata: { reason: result.reason || 'authentication_required', provider: result.provider || authenticationProvider.getProviderName() }
      });
      throw authenticationRequired(result.reason || 'Authentication is required.');
    }

    req.auth = {
      userId: result.userId,
      provider: result.provider || authenticationProvider.getProviderName()
    };
    syncTenantContext(req);
    await recordAuthAudit(auditService, req, {
      action: 'user_authenticated',
      outcome: 'success',
      summary: 'User authenticated',
      metadata: { provider: req.auth.provider }
    });
    await next();
  };
}

async function recordAuthAudit(auditService, req, event) {
  if (!auditService) return;
  try {
    await auditService.record(createAuditEventFromContext({
      context: req.context || {},
      action: event.action,
      category: 'authentication',
      outcome: event.outcome,
      summary: event.summary,
      metadata: event.metadata || {}
    }));
  } catch (error) {
    console.warn(`Audit warning: ${error.message}`);
  }
}
