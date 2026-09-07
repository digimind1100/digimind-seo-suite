export class StorageProvider {
  constructor({ name = 'storage' } = {}) {
    this.name = name;
    this.connected = false;
  }

  async connect() {
    this.connected = true;
    return this;
  }

  async disconnect() {
    this.connected = false;
  }

  isAvailable() {
    return true;
  }

  getRepository() {
    throw new Error('Storage providers must implement getRepository(name).');
  }

  getMetadata() {
    return { name: this.name, connected: this.connected };
  }
}
