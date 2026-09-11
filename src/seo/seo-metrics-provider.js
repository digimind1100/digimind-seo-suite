export class SeoMetricsProvider {
  constructor({ providerName = 'SeoMetricsProvider' } = {}) {
    this.providerName = providerName;
  }
  isAvailable() { return false; }
  async getKeywordMetrics() { throw new Error('SeoMetricsProvider.getKeywordMetrics must be implemented.'); }
  normalizeMetrics(response = {}) { return { provider: this.providerName, ...response }; }
}
