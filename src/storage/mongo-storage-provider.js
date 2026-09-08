import { StorageProvider } from './storage-provider.js';
import { MongoConnectionManager } from './mongo-connection-manager.js';
import { createMongoRepositories } from '../repositories/mongodb-repositories.js';

export class MongoStorageProvider extends StorageProvider {
  constructor({ uri, dbName, connectionManager } = {}) {
    super({ name: 'mongodb' });
    this.connectionManager = connectionManager || new MongoConnectionManager({ uri, dbName });
    this.repositories = null;
  }

  isAvailable() { return this.connectionManager.isConfigured(); }

  async connect() {
    const result = await this.connectionManager.connect();
    if (!result.success) return result;
    this.repositories = createMongoRepositories(result.database);
    await this.initializeIndexes(result.database);
    this.connected = true;
    return { success: true, provider: this };
  }

  async disconnect() { await this.connectionManager.disconnect(); this.repositories = null; this.connected = false; }

  getRepository(name) {
    if (!this.repositories?.[name]) throw new Error(`MongoDB repository is not connected: ${name}.`);
    return this.repositories[name];
  }

  async health() { return this.connectionManager.ping(); }
  async initializeIndexes(database) {
    const definitions = {
      projects: [['id', { unique: true }], ['organizationId'], ['domain'], [['organizationId', 1], ['status', 1]]],
      prospects: [['id', { unique: true }], ['projectId'], ['domain'], [['projectId', 1], ['domain', 1]]],
      tasks: [['id', { unique: true }], ['projectId'], ['status'], [['projectId', 1], ['status', 1]]],
      approvals: [['id', { unique: true }], ['projectId'], ['status']],
      execution_records: [['id', { unique: true }], ['projectId'], ['taskId'], [['projectId', 1], ['executionStatus', 1]], [['taskId', 1], ['attemptNumber', 1]]],
      operational_runs: [['id', { unique: true }], ['projectId'], ['status'], [['projectId', 1], ['createdAt', -1]]]
      ,organizations: [['id', { unique: true }], ['slug', { unique: true }]]
      ,users: [['id', { unique: true }], ['email', { unique: true }]]
      ,organization_memberships: [['id', { unique: true }], ['organizationId'], ['userId'], [['organizationId', 1], ['userId', 1]], [['organizationId', 1], ['role', 1]]]
      ,external_identities: [['id', { unique: true }], ['userId'], [[['provider', 1], ['providerUserId', 1]], { unique: true }]]
    };
    for (const [collectionName, indexes] of Object.entries(definitions)) {
      for (const [field, options] of indexes) {
        const key = Array.isArray(field) ? Object.fromEntries(field) : { [field]: 1 };
        await database.collection(collectionName).createIndex(key, options || {});
      }
    }
  }
  getMetadata() { return { name: this.name, connected: this.connected, configured: this.isAvailable(), dbName: this.connectionManager.dbName }; }
}
