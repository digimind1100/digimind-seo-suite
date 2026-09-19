export class SearchPerformanceProviderRegistry {
  constructor({ providers = [], defaultName = '' } = {}) {
    this.providers = new Map();
    providers.forEach((provider) => this.register(provider));
    this.defaultName = defaultName || providers[0]?.providerName || '';
  }
  register(provider) {
    if (!provider?.providerName) throw new Error('Search performance provider must define providerName.');
    this.providers.set(provider.providerName, provider);
    if (!this.defaultName) this.defaultName = provider.providerName;
    return provider;
  }
  list() { return [...this.providers.values()]; }
  get(name) { return this.providers.get(name) || null; }
  getDefault() { return this.get(this.defaultName) || this.list()[0] || null; }
  isAvailable(name) { return Boolean((name ? this.get(name) : this.getDefault())?.isAvailable()); }
  async fetch(request = {}, providerName = '') {
    const provider = providerName ? this.get(providerName) : this.getDefault();
    if (!provider) throw new Error('Search performance provider not found.');
    provider.validateRequest(request);
    const response = await provider.fetchPerformance(request);
    return provider.normalizeResponse(response, request);
  }
}
