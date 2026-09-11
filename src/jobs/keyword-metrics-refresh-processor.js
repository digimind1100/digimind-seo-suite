import { JobProcessor } from './job-processor.js';

export class KeywordMetricsRefreshProcessor extends JobProcessor {
  constructor({ seoIntelligenceService, metricsProviderRegistry } = {}) {
    super({ processorName: 'keyword-metrics-refresh-processor', supportedJobTypes: ['keyword_metrics_refresh'] });
    this.seoIntelligenceService = seoIntelligenceService;
    this.metricsProviderRegistry = metricsProviderRegistry;
  }
  async process(job, context = {}) {
    const keyword = await this.seoIntelligenceService.keywordRepository.findById(job.payload.keywordId);
    const market = await this.seoIntelligenceService.searchMarketRepository.findById(keyword?.marketId || job.payload.marketId);
    if (!keyword || !market) return { success: false, failure: { code: 'SEO_METRICS_INPUT_MISSING', retryable: false, reason: 'missing_input' } };
    const provider = this.metricsProviderRegistry.resolve(job.payload.providerName);
    if (!provider?.isAvailable()) return { success: false, failure: { code: 'SEO_METRICS_PROVIDER_UNAVAILABLE', retryable: false, reason: 'provider_unavailable' } };
    const metrics = await provider.getKeywordMetrics({ keywordId: keyword.id, marketId: market.id, keyword: keyword.keyword });
    await this.seoIntelligenceService.recordKeywordMetrics({ ...metrics, keywordId: keyword.id, marketId: market.id, provider: provider.providerName }, { ...context, organizationId: keyword.organizationId, projectId: keyword.projectId });
    return { success: true, resultSummary: 'keyword_metrics_recorded' };
  }
}
