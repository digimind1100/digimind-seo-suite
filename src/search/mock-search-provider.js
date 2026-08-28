import { SearchProvider } from './search-provider.js';

export class MockSearchProvider extends SearchProvider {
  constructor({ available = true } = {}) {
    super({ providerName: 'MockSearchProvider' });
    this.available = available;
  }

  isAvailable() {
    return this.available;
  }

  validateQuery(query) {
    if (typeof query !== 'string' || query.trim() === '') {
      throw new Error('Search query must be a non-empty string.');
    }

    return true;
  }

  search(query) {
    this.validateQuery(query);
    const normalizedQuery = query.trim();
    const words = normalizedQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const querySeed = words.slice(0, 2).join('-') || 'seo';

    return [
      {
        title: `${normalizedQuery} resource guide`,
        url: `https://results.example/${querySeed}/resource-guide`,
        snippet: `A practical resource related to ${normalizedQuery}.`,
        position: 1,
        query: normalizedQuery
      },
      {
        title: `${normalizedQuery} community discussion`,
        url: 'https://community.example/discussions/seo-operations',
        snippet: `A relevant community discussion about ${normalizedQuery}.`,
        position: 2,
        query: normalizedQuery
      },
      {
        title: `${normalizedQuery} directory listing`,
        url: `https://directory.example/listings/${querySeed}`,
        snippet: `A directory listing connected to ${normalizedQuery}.`,
        position: 3,
        query: normalizedQuery
      }
    ];
  }

  normalizeResults(results) {
    if (!Array.isArray(results)) {
      throw new Error('Search provider results must be an array.');
    }

    return results.map((result, index) => {
      const parsedUrl = new URL(result.url);
      return {
        title: String(result.title || '').trim(),
        url: parsedUrl.toString(),
        domain: parsedUrl.hostname.toLowerCase(),
        snippet: String(result.snippet || '').trim(),
        position: Number(result.position) || index + 1,
        source: this.providerName,
        query: String(result.query || '').trim()
      };
    });
  }
}
