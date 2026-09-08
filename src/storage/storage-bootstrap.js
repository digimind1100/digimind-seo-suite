import path from 'node:path';
import { getStorageConfig } from '../config/storage-config.js';
import { StorageProviderRegistry } from './storage-provider-registry.js';
import { CsvStorageProvider } from './csv-storage-provider.js';
import { MongoStorageProvider } from './mongo-storage-provider.js';

export function createStorageBootstrap({ environment = process.env, dataDirectory = path.resolve('data'), providers = null } = {}) {
  const config = getStorageConfig(environment);
  const csv = new CsvStorageProvider({ dataDirectory });
  const mongo = new MongoStorageProvider({
    uri: config.mongoUri,
    dbName: config.mongoDbName,
    connectTimeoutMS: config.mongoConnectTimeoutMs,
    serverSelectionTimeoutMS: config.mongoServerSelectionTimeoutMs
  });
  const registry = new StorageProviderRegistry({ providers: providers || [csv, mongo], defaultName: config.provider });
  return { config, registry, provider: registry.getDefault() };
}
