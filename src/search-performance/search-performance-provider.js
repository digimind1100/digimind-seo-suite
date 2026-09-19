import { createSearchPerformanceRecord } from '../models/search-performance.js';

export class SearchPerformanceProvider {
  constructor({ providerName = 'search-performance-provider' } = {}) {
    this.providerName = providerName;
  }
  isAvailable() { return true; }
  validateRequest(request = {}) {
    const missing = ['organizationId', 'projectId', 'periodStart', 'periodEnd'].filter((field) => !request[field]);
    if (missing.length) throw new Error(`Missing performance provider request fields: ${missing.join(', ')}`);
    return true;
  }
  async fetchPerformance() { throw new Error('SearchPerformanceProvider.fetchPerformance must be implemented.'); }
  normalizeResponse(response = {}, request = {}) {
    return {
      records: (response.records || []).map((record) => createSearchPerformanceRecord({ ...record, organizationId: request.organizationId, projectId: request.projectId, sourceId: request.sourceId || '', syncRunId: request.syncRunId || '', provider: this.providerName })),
      partial: Boolean(response.partial),
      truncated: Boolean(response.truncated),
      nextPageToken: response.nextPageToken || null
    };
  }
}
