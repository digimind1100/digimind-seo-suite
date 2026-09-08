import http from 'node:http';
import { createApiApp, parseAllowedOrigins } from './app.js';
import { DevelopmentAuthenticationProvider } from './auth/development-authentication-provider.js';
import { createApiServices } from './service-factory.js';
import { createStorageBootstrap } from '../storage/storage-bootstrap.js';

const port = Number(process.env.DIGIMIND_API_PORT || process.env.PORT || 3000);
const storage = createStorageBootstrap();
const services = createApiServices();
const app = createApiApp({
  services,
  authenticationProvider: new DevelopmentAuthenticationProvider({ userService: services.userService }),
  storageProvider: storage.provider,
  allowedOrigins: parseAllowedOrigins(process.env.DIGIMIND_ALLOWED_ORIGINS),
  enableRequestLogging: true
});

const server = http.createServer((req, res) => app.handle(req, res));

server.listen(port, () => {
  console.log(JSON.stringify({ service: 'digimind-seo-suite', api: 'v1', port, storage: storage.provider?.name || null }));
});

async function shutdown(signal) {
  console.log(JSON.stringify({ signal, message: 'Stopping DigiMind API server.' }));
  server.close(async () => {
    if (typeof storage.provider?.disconnect === 'function') {
      await storage.provider.disconnect();
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
