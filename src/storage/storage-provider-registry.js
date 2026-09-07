export class StorageProviderRegistry {
  constructor({ providers = [], defaultName = null } = {}) {
    this.providers = new Map();
    this.defaultName = defaultName;
    providers.forEach((provider) => this.register(provider));
  }

  register(provider) {
    if (!provider || typeof provider.name !== 'string' || !provider.name.trim()) {
      return { success: false, error: { code: 'INVALID_PROVIDER', message: 'Storage provider must define a name.' } };
    }
    if (this.providers.has(provider.name)) {
      return { success: false, error: { code: 'PROVIDER_EXISTS', message: `Storage provider already registered: ${provider.name}.` } };
    }
    this.providers.set(provider.name, provider);
    if (!this.defaultName) this.defaultName = provider.name;
    return { success: true, provider };
  }

  list() {
    return [...this.providers.values()].map((provider) => ({ name: provider.name, available: Boolean(provider.isAvailable()), metadata: provider.getMetadata() }));
  }

  get(name) {
    return this.providers.get(name) || null;
  }

  setDefault(name) {
    if (!this.providers.has(name)) return { success: false, error: { code: 'PROVIDER_NOT_FOUND', message: `Storage provider not found: ${name}.` } };
    this.defaultName = name;
    return { success: true, provider: this.providers.get(name) };
  }

  getDefault() {
    return this.get(this.defaultName);
  }

  resolve(name) {
    const provider = name ? this.get(name) : this.getDefault();
    if (!provider) return { success: false, error: { code: 'NO_STORAGE_PROVIDER', message: 'No storage provider is configured.' } };
    if (!provider.isAvailable()) return { success: false, error: { code: 'STORAGE_UNAVAILABLE', message: `Storage provider is unavailable: ${provider.name}.` } };
    return { success: true, provider };
  }
}
