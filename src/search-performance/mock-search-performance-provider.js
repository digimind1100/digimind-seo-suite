import { SearchPerformanceProvider } from './search-performance-provider.js';

export class MockSearchPerformanceProvider extends SearchPerformanceProvider {
  constructor({ records = defaultPerformanceRecords(), fail = false, partial = false, truncated = false, pageSize = 0 } = {}) {
    super({ providerName: 'mock' });
    this.records = records;
    this.fail = fail;
    this.partial = partial;
    this.truncated = truncated;
    this.pageSize = pageSize;
    this.networkCalls = 0;
  }
  async fetchPerformance(request = {}) {
    if (this.fail || request.failProvider) throw new Error('Mock search performance provider failure.');
    const filtered = this.records.filter((record) => record.date >= request.periodStart && record.date <= request.periodEnd && (!request.searchType || record.searchType === request.searchType));
    const offset = Number(request.pageToken || 0);
    const limit = Number(request.rowLimit || this.pageSize || filtered.length || 1000);
    const rows = filtered.slice(offset, offset + limit);
    const nextOffset = offset + limit;
    return {
      records: rows,
      partial: this.partial || Boolean(request.partial),
      truncated: this.truncated || nextOffset < filtered.length,
      nextPageToken: nextOffset < filtered.length ? String(nextOffset) : null
    };
  }
}

export function defaultPerformanceRecords() {
  return [
    { date: '2026-09-01', query: 'CV Maker Pakistan', pageUrl: 'https://example.com/cv-maker', country: 'PK', device: 'desktop', searchAppearance: 'web', searchType: 'web', clicks: 10, impressions: 100, averagePosition: 11 },
    { date: '2026-09-02', query: '  cv   maker pakistan ', pageUrl: 'https://example.com/cv-maker/', country: 'PK', device: 'desktop', searchAppearance: 'web', searchType: 'web', clicks: 12, impressions: 120, averagePosition: 10 },
    { date: '2026-09-02', query: 'resume builder', pageUrl: 'https://example.com/resume-builder', country: 'US', device: 'mobile', searchAppearance: 'web', searchType: 'web', clicks: 3, impressions: 80, averagePosition: 18 },
    { date: '2026-09-03', query: 'cover letter format', pageUrl: 'https://example.com/cv-maker', country: 'US', device: 'mobile', searchAppearance: 'web', searchType: 'web', clicks: 0, impressions: 60, averagePosition: 14 }
  ];
}
