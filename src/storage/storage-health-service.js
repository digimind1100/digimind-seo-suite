export class StorageHealthService {
  constructor({ provider } = {}) { this.provider = provider; }

  async getHealth({ ping = false } = {}) {
    const started = Date.now();
    if (!this.provider) return { provider: null, available: false, connected: false, latencyMs: 0, errors: ['Storage provider is not configured.'] };
    if (ping && typeof this.provider.health === 'function') {
      const result = await this.provider.health();
      return { provider: this.provider.name, available: Boolean(result.available ?? result.success), connected: Boolean(result.connected), latencyMs: Date.now() - started, errors: result.error ? [result.error.message] : [] };
    }
    return { provider: this.provider.name, available: Boolean(this.provider.isAvailable()), connected: Boolean(this.provider.connected), latencyMs: Date.now() - started, errors: [] };
  }
}
