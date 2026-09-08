import { ApiRouter } from './router.js';
import { createApiServices } from './service-factory.js';
import { registerV1Routes } from './routes/v1.js';
import { attachRequestContext } from './middleware/request-context.js';
import { applySecurityHeaders, corsMiddleware } from './middleware/security.js';
import { logRequest } from './middleware/logging.js';

export function createApiApp({
  services = createApiServices(),
  authenticationProvider = null,
  storageProvider = null,
  allowedOrigins = [],
  enableRequestLogging = false
} = {}) {
  const router = new ApiRouter();
  const provider = authenticationProvider || createUnavailableAuthenticationProvider();

  router.use(attachRequestContext, applySecurityHeaders, corsMiddleware({ allowedOrigins }));
  if (enableRequestLogging) router.use(logRequest);
  registerV1Routes(router, { services, authenticationProvider: provider, storageProvider });

  return {
    services,
    authenticationProvider: provider,
    handle: (req, res) => router.handle(req, res)
  };
}

export function parseAllowedOrigins(value = '') {
  return String(value || '').split(',').map((origin) => origin.trim()).filter(Boolean);
}

function createUnavailableAuthenticationProvider() {
  return {
    async authenticate() {
      return { authenticated: false, reason: 'Authentication provider is not configured.' };
    },
    getProviderName() {
      return 'unconfigured';
    },
    isAvailable() {
      return false;
    }
  };
}
