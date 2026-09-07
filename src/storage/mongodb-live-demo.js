import { createStorageBootstrap } from './storage-bootstrap.js';
import { StorageHealthService } from './storage-health-service.js';

const bootstrap = createStorageBootstrap();
if (!bootstrap.config.mongoUri) {
  console.log(JSON.stringify({ status: 'skipped', reason: 'MONGODB_URI is not configured.', warnings: [], errors: [] }, null, 2));
} else {
  const provider = bootstrap.registry.get('mongodb');
  const connected = await provider.connect();
  if (!connected.success) {
    console.log(JSON.stringify({ status: 'failed', provider: 'mongodb', warnings: [], errors: [connected.error.message] }, null, 2));
    process.exitCode = 1;
  } else {
    const health = await new StorageHealthService({ provider }).getHealth({ ping: true });
    console.log(JSON.stringify({ status: health.errors.length ? 'failed' : 'connected', provider: 'mongodb', health, warnings: [], errors: health.errors }, null, 2));
    await provider.disconnect();
    if (health.errors.length) process.exitCode = 1;
  }
}
