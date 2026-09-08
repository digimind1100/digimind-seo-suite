import { authenticationRequired } from '../errors/api-error.js';
import { syncTenantContext } from './request-context.js';

export function authenticateRequest(authenticationProvider) {
  return async (req, _res, next) => {
    if (!authenticationProvider?.isAvailable()) {
      throw authenticationRequired('Authentication provider is unavailable.');
    }

    const result = await authenticationProvider.authenticate(req);
    if (!result.authenticated) {
      throw authenticationRequired(result.reason || 'Authentication is required.');
    }

    req.auth = {
      userId: result.userId,
      provider: result.provider || authenticationProvider.getProviderName()
    };
    syncTenantContext(req);
    await next();
  };
}
