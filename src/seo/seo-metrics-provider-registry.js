export class SeoMetricsProviderRegistry {
  constructor({ providers = [] } = {}) {
    this.providers = new Map();
    providers.forEach((provider) => this.register(provider));
  }
  register(provider) {
    if (!provider?.providerName) throw new Error('SEO metrics provider must define providerName.');
    this.providers.set(provider.providerName, provider);
    return provider;
  }
  list() { return [...this.providers.values()]; }
  resolve(providerName) { return this.providers.get(providerName) || this.list().find((provider) => provider.isAvailable()) || null; }
}
