import { startApiServer, stopApiServer } from './bootstrap.js';

let runtime;
try {
  runtime = await startApiServer({ environment: process.env, enableRequestLogging: true });
} catch (error) {
  console.error(JSON.stringify({ service: 'digimind-seo-suite', api: 'v1', startup: 'failed', code: error.code || 'API_STARTUP_FAILED', message: error.message }));
  process.exit(1);
}

async function shutdown(signal) {
  console.log(JSON.stringify({ signal, message: 'Stopping DigiMind API server.' }));
  await stopApiServer(runtime);
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
