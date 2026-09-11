import { JobProcessor } from './job-processor.js';

export class SerpRefreshProcessor extends JobProcessor {
  constructor({ seoIntelligenceService, searchProviderRegistry } = {}) {
    super({ processorName: 'serp-refresh-processor', supportedJobTypes: ['serp_snapshot_refresh'] });
    this.seoIntelligenceService = seoIntelligenceService;
    this.searchProviderRegistry = searchProviderRegistry;
  }
  async process(job, context = {}) {
    const keyword = await this.seoIntelligenceService.keywordRepository.findById(job.payload.keywordId);
    const market = await this.seoIntelligenceService.searchMarketRepository.findById(keyword?.marketId || job.payload.marketId);
    if (!keyword || !market) return { success: false, failure: { code: 'SEO_REFRESH_INPUT_MISSING', retryable: false, reason: 'missing_input' } };
    const provider = job.payload.providerName ? this.searchProviderRegistry.getProvider?.(job.payload.providerName) : this.searchProviderRegistry.getDefaultProvider?.();
    if (!provider?.isAvailable()) return { success: false, failure: { code: 'SEARCH_PROVIDER_UNAVAILABLE', retryable: false, reason: 'provider_unavailable' } };
    const normalized = await this.searchProviderRegistry.search(keyword.keyword, { providerName: provider.providerName, market });
    await this.seoIntelligenceService.recordSerpSnapshot({ keywordId: keyword.id, marketId: market.id, query: keyword.keyword, provider: provider.providerName, results: normalized }, { ...context, organizationId: keyword.organizationId, projectId: keyword.projectId });
    return { success: true, resultSummary: 'serp_snapshot_recorded' };
  }
}
