import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageProviderRegistry } from './storage-provider-registry.js';
import { CsvStorageProvider } from './csv-storage-provider.js';
import { MockDatabaseStorageProvider } from './mock-database-storage-provider.js';
import { getStorageConfig } from '../config/storage-config.js';
import { MongoConnectionManager } from './mongo-connection-manager.js';

test('storage provider registry defaults to CSV and resolves clean errors', () => {
  const csv = new CsvStorageProvider();
  const registry = new StorageProviderRegistry({ providers: [csv] });
  assert.equal(registry.getDefault().name, 'csv');
  assert.equal(registry.resolve().success, true);
  assert.equal(registry.setDefault('missing').success, false);
});

test('storage configuration defaults to CSV without Mongo credentials', () => {
  const config = getStorageConfig({});
  assert.equal(config.provider, 'csv');
  assert.equal(config.mongoUri, '');
  assert.equal(config.mongoDbName, 'digimind_seo_suite');
});

test('repository scoping and application IDs remain stable across mock storage', async () => {
  const provider = new MockDatabaseStorageProvider();
  const repository = provider.getRepository('tasks');
  await repository.createTask({ id: 'task-a', projectId: 'project-a', status: 'pending' });
  await repository.createTask({ id: 'task-b', projectId: 'project-b', status: 'pending' });
  assert.deepEqual((await repository.listTasks({ projectId: 'project-a' })).map((task) => task.id), ['task-a']);
  assert.equal((await repository.findById('task-a')).id, 'task-a');
});

test('Mongo connection errors are sanitized and missing config is safe', async () => {
  const manager = new MongoConnectionManager({ uri: '', dbName: 'test' });
  const result = await manager.connect();
  assert.equal(result.success, false);
  assert.equal(result.error.code, 'MONGODB_NOT_CONFIGURED');
  assert.doesNotMatch(result.error.message, /mongodb:\/\/|password|secret/i);
});
