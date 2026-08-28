import test from 'node:test';
import assert from 'node:assert/strict';
import { DataForSeoSearchProvider } from './dataforseo-search-provider.js';
import { MockSearchProvider } from './mock-search-provider.js';
import { SearchProviderRegistry } from './search-provider-registry.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';

test('DataForSEO provider defaults to deterministic mock mode', () => {
  const provider = new DataForSeoSearchProvider();
  const results = provider.search('seo operations', { location: 'Global', language: 'English' });
  const normalized = provider.normalizeResults(results);

  assert.equal(provider.providerName, 'DataForSeoSearchProvider');
  assert.equal(provider.mode, 'mock');
  assert.equal(normalized.length, 2);
  assert.deepEqual(Object.keys(normalized[0]), [
    'title', 'url', 'domain', 'snippet', 'position', 'source', 'query', 'searchEngine', 'location', 'language'
  ]);
  assert.equal(provider.getMetadata().estimatedCost, 0);
});

test('DataForSEO live mode reports missing credentials without a network request', () => {
  const provider = new DataForSeoSearchProvider({ mode: 'live', login: '', password: '' });
  assert.equal(provider.isAvailable(), false);
  assert.throws(() => provider.search('seo query'), /configuration error/i);
  assert.equal(provider.getMetadata().requests, 1);
});

test('registry routes DataForSEO mock results into Discovery Engine and preserves MockSearchProvider', () => {
  const registry = new SearchProviderRegistry();
  const mockProvider = new MockSearchProvider();
  const dataForSeoProvider = new DataForSeoSearchProvider({ mode: 'mock' });
  registry.registerProvider(mockProvider);
  registry.registerProvider(dataForSeoProvider);

  const result = new OpportunityDiscoveryEngine({ searchProviderRegistry: registry }).plan({
    projectName: 'Generic SEO Project',
    niche: 'SEO operations',
    keywords: ['seo operations'],
    searchOptions: { providerName: dataForSeoProvider.providerName }
  });

  assert.equal(registry.listProviders().length, 2);
  assert.equal(result.searchProviderMetadata.provider, dataForSeoProvider.providerName);
  assert.equal(result.searchResults[0].source, dataForSeoProvider.providerName);
  assert.equal(result.searchResults[0].searchEngine, 'google');
  assert.equal(mockProvider.search('mock query').length, 3);
});
