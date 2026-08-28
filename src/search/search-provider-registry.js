export class SearchProviderRegistry {
  constructor({ providers = [] } = {}) {
    this.providers = [];
    this.lastProvider = null;
    providers.forEach((provider) => this.registerProvider(provider));
  }

  registerProvider(provider) {
    if (!provider || typeof provider !== 'object' || Array.isArray(provider)) {
      throw new Error('Search provider must be an object.');
    }

    if (typeof provider.providerName !== 'string' || provider.providerName.trim() === '') {
      throw new Error('Search provider must define providerName.');
    }

    for (const method of ['isAvailable', 'validateQuery', 'search', 'normalizeResults']) {
      if (typeof provider[method] !== 'function') {
        throw new Error(`Search provider ${provider.providerName} must implement ${method}().`);
      }
    }

    if (this.getProvider(provider.providerName)) {
      throw new Error(`Search provider already registered: ${provider.providerName}.`);
    }

    this.providers.push(provider);
    return provider;
  }

  listProviders() {
    return this.providers.map((provider) => ({
      providerName: provider.providerName,
      available: Boolean(provider.isAvailable())
    }));
  }

  getProvider(name) {
    if (typeof name !== 'string' || name.trim() === '') {
      return null;
    }

    return this.providers.find((provider) => provider.providerName.toLowerCase() === name.trim().toLowerCase()) || null;
  }

  getDefaultProvider() {
    return this.providers.find((provider) => provider.isAvailable()) || null;
  }

  search(query, options = {}) {
    const provider = options.providerName
      ? this.getProvider(options.providerName)
      : this.getDefaultProvider();

    if (options.providerName && !provider) {
      throw new Error(`Search provider not found: ${options.providerName}.`);
    }

    if (!provider) {
      throw new Error('No available search provider is registered.');
    }

    if (!provider.isAvailable()) {
      throw new Error(provider.getAvailabilityError?.() || `Search provider unavailable: ${provider.providerName}.`);
    }

    provider.validateQuery(query);
    const results = provider.search(query, options);
    if (results && typeof results.then === 'function') {
      return results.then((resolvedResults) => {
        this.lastProvider = provider;
        return provider.normalizeResults(resolvedResults);
      });
    }

    this.lastProvider = provider;
    return provider.normalizeResults(results);
  }

  getProviderMetadata(name) {
    const provider = name ? this.getProvider(name) : this.lastProvider || this.getDefaultProvider();
    return provider?.getMetadata ? provider.getMetadata() : null;
  }
}
