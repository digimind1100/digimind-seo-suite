import { StorageProvider } from './storage-provider.js';
import { MongoConnectionManager } from './mongo-connection-manager.js';
import { createMongoRepositories } from '../repositories/mongodb-repositories.js';
import { MongoIndexManager } from './mongo-index-manager.js';

export class MongoStorageProvider extends StorageProvider {
  constructor({ uri, dbName, connectTimeoutMS, serverSelectionTimeoutMS, connectionManager, indexManager } = {}) {
    super({ name: 'mongodb' });
    this.connectionManager = connectionManager || new MongoConnectionManager({ uri, dbName, connectTimeoutMS, serverSelectionTimeoutMS });
    this.indexManager = indexManager || new MongoIndexManager();
    this.repositories = null;
  }

  isAvailable() { return this.connectionManager.isConfigured(); }

  async connect() {
    const result = await this.connectionManager.connect();
    if (!result.success) return result;
    this.repositories = createMongoRepositories(result.database);
    await this.indexManager.initialize(result.database);
    this.connected = true;
    return { success: true, provider: this };
  }

  async disconnect() { await this.connectionManager.disconnect(); this.repositories = null; this.connected = false; }

  getRepository(name) {
    if (!this.repositories?.[name]) throw new Error(`MongoDB repository is not connected: ${name}.`);
    return this.repositories[name];
  }

  async health() { return this.connectionManager.ping(); }
  async initializeIndexes(database) { return this.indexManager.initialize(database); }
  getMetadata() { return { name: this.name, connected: this.connected, configured: this.isAvailable(), dbName: this.connectionManager.dbName }; }
}
