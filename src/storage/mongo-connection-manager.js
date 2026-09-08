import { MongoClient } from 'mongodb';

function safeMessage(error) {
  return String(error?.message || 'MongoDB operation failed.')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted connection]')
    .replace(/(password|username|user|auth)[^,;\s]*[=:][^,;\s]*/gi, '$1=[redacted]');
}

export class MongoConnectionManager {
  constructor({ uri, dbName, connectTimeoutMS = 10000, serverSelectionTimeoutMS = 10000, clientFactory = (value, options) => new MongoClient(value, options) } = {}) {
    this.uri = uri || '';
    this.dbName = dbName || 'digimind_seo_suite';
    this.options = { connectTimeoutMS, serverSelectionTimeoutMS };
    this.clientFactory = clientFactory;
    this.client = null;
    this.database = null;
    this.connecting = null;
  }

  isConfigured() { return Boolean(this.uri); }
  isConnected() { return Boolean(this.database); }

  async connect() {
    if (!this.isConfigured()) return { success: false, error: { code: 'MONGODB_NOT_CONFIGURED', message: 'MongoDB is not configured.' } };
    if (this.database) return { success: true, database: this.database };
    if (this.connecting) return this.connecting;
    this.connecting = this.openConnection();
    const result = await this.connecting;
    this.connecting = null;
    return result;
  }

  async openConnection() {
    try {
      this.client = this.clientFactory(this.uri, this.options);
      await this.client.connect();
      this.database = this.client.db(this.dbName);
      return { success: true, database: this.database };
    } catch (error) {
      this.client = null;
      this.database = null;
      return { success: false, error: { code: 'MONGODB_CONNECT_FAILED', message: safeMessage(error) } };
    }
  }

  async ping() {
    if (!this.database) {
      const connected = await this.connect();
      if (!connected.success) return { ...connected, available: false, connected: false };
    }
    try {
      await this.database.command({ ping: 1 });
      return { success: true, available: true, connected: true };
    } catch (error) {
      return { success: false, available: false, connected: false, error: { code: 'MONGODB_PING_FAILED', message: safeMessage(error) } };
    }
  }

  async disconnect() {
    if (this.client) await this.client.close();
    this.client = null;
    this.database = null;
  }
}
