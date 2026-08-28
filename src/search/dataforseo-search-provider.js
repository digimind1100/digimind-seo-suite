import { SearchProvider } from './search-provider.js';

const ALLOWED_MODES = ['mock', 'live', 'standard'];

function getEnvironmentValue(name) {
  return typeof process !== 'undefined' && process.env ? process.env[name] || '' : '';
}

function normalizeMode(mode) {
  const value = String(mode || 'mock').trim().toLowerCase();
  return ALLOWED_MODES.includes(value) ? value : 'mock';
}

function extractItems(results) {
  if (Array.isArray(results)) {
    return results;
  }

  if (Array.isArray(results?.items)) {
    return results.items;
  }

  if (Array.isArray(results?.tasks)) {
    return results.tasks.flatMap((task) => (Array.isArray(task.result) ? task.result.flatMap((result) => result.items || []) : []));
  }

  return [];
}

export class DataForSeoSearchProvider extends SearchProvider {
  constructor({ login, password, mode } = {}) {
    super({ providerName: 'DataForSeoSearchProvider' });
    this.login = login ?? getEnvironmentValue('DATAFORSEO_LOGIN');
    this.password = password ?? getEnvironmentValue('DATAFORSEO_PASSWORD');
    this.mode = normalizeMode(mode ?? (getEnvironmentValue('DATAFORSEO_MODE') || 'mock'));
    this.requests = 0;
    this.resultsReturned = 0;
    this.estimatedCost = 0;
  }

  isAvailable() {
    return this.mode === 'mock' || Boolean(this.login && this.password);
  }

  getAvailabilityError() {
    if (this.mode !== 'mock' && (!this.login || !this.password)) {
      return `DataForSEO configuration error: DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD are required for ${this.mode} mode.`;
    }

    return null;
  }

  validateQuery(query) {
    if (typeof query !== 'string' || query.trim() === '') {
      throw new Error('DataForSEO search query must be a non-empty string.');
    }

    return true;
  }

  search(query, options = {}) {
    this.validateQuery(query);
    this.requests += 1;

    if (this.getAvailabilityError()) {
      throw new Error(this.getAvailabilityError());
    }

    if (this.mode !== 'mock') {
      throw new Error('DataForSEO live API requests are not implemented yet. No network request was made.');
    }

    const normalizedQuery = query.trim();
    const location = options.location || 'Global';
    const language = options.language || 'English';
    const querySeed = normalizedQuery.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'seo';

    const results = [
      {
        title: `${normalizedQuery} resource guide`,
        url: `https://dataforseo.example/resources/${querySeed}`,
        description: `A deterministic DataForSEO-style result for ${normalizedQuery}.`,
        rank_group: 1,
        query: normalizedQuery,
        search_engine: options.searchEngine || 'google',
        location,
        language
      },
      {
        title: `${normalizedQuery} industry directory`,
        url: `https://directory.example/dataforseo/${querySeed}`,
        description: `A directory result related to ${normalizedQuery}.`,
        rank_group: 2,
        query: normalizedQuery,
        search_engine: options.searchEngine || 'google',
        location,
        language
      }
    ];

    this.resultsReturned += results.length;
    return results;
  }

  normalizeResults(results) {
    const items = extractItems(results);
    return items.map((item, index) => {
      const url = String(item.url || item.link || '').trim();
      const parsedUrl = url ? new URL(url) : null;
      return {
        title: String(item.title || '').trim(),
        url,
        domain: parsedUrl?.hostname?.toLowerCase() || '',
        snippet: String(item.snippet || item.description || '').trim(),
        position: Number(item.position || item.rank_group || item.rank_absolute) || index + 1,
        source: this.providerName,
        query: String(item.query || '').trim(),
        searchEngine: String(item.searchEngine || item.search_engine || 'google').trim(),
        location: String(item.location || 'Global').trim(),
        language: String(item.language || 'English').trim()
      };
    });
  }

  getMetadata() {
    return {
      provider: this.providerName,
      mode: this.mode,
      requests: this.requests,
      resultsReturned: this.resultsReturned,
      estimatedCost: this.mode === 'mock' ? 0 : this.estimatedCost
    };
  }
}
