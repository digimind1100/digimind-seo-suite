import { SeoMetricsProvider } from './seo-metrics-provider.js';

export class MockSeoMetricsProvider extends SeoMetricsProvider {
  constructor({ available = true } = {}) {
    super({ providerName: 'MockSeoMetricsProvider' });
    this.available = available;
  }
  isAvailable() { return this.available; }
  async getKeywordMetrics(request = {}) {
    return this.normalizeMetrics({
      keywordId: request.keywordId,
      marketId: request.marketId,
      searchVolume: 1200,
      competition: 0.42,
      competitionIndex: 42,
      cpc: 1.25,
      keywordDifficulty: null,
      metadata: { provenance: 'mock/test data' }
    });
  }
}
