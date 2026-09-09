export class SchedulerProviderRegistry {
  constructor({ providers = [] } = {}) {
    this.providers = new Map();
    this.defaultProviderName = null;
    providers.forEach((provider) => this.register(provider));
  }

  register(provider) {
    if (!provider?.providerName) throw new Error('Scheduler provider must define providerName.');
    this.providers.set(provider.providerName, provider);
    if (!this.defaultProviderName) this.defaultProviderName = provider.providerName;
    return provider;
  }

  list() { return [...this.providers.values()]; }
  get(name) { return this.providers.get(name) || null; }
  getDefault() { return this.get(this.defaultProviderName); }
  setDefault(name) { if (!this.providers.has(name)) return { success: false, error: `Scheduler provider not found: ${name}` }; this.defaultProviderName = name; return { success: true, provider: this.getDefault() }; }
  resolve(name = null) { const provider = name ? this.get(name) : this.getDefault(); return provider ? { success: true, provider } : { success: false, error: 'Scheduler provider not found.' }; }
}
