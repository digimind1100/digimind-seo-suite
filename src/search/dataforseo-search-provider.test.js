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

test('registry routes DataForSEO mock results into Discovery Engine and preserves MockSearchProvider', async () => {
  const registry = new SearchProviderRegistry();
  const mockProvider = new MockSearchProvider();
  const dataForSeoProvider = new DataForSeoSearchProvider({ mode: 'mock' });
  registry.registerProvider(mockProvider);
  registry.registerProvider(dataForSeoProvider);

  const result = await new OpportunityDiscoveryEngine({ searchProviderRegistry: registry }).plan({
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

test('DataForSEO live mode sends one controlled request and ignores unsupported result types', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        status_code: 20000,
        tasks: [{
          status_code: 20000,
          cost: 0.002,
          result: [{
            items: [
              { type: 'organic', title: 'SEO Tools', url: 'https://example.com/tools', description: 'Tools.', rank_group: 1 },
              { type: 'featured_snippet', title: 'Unsupported', url: 'https://example.com/snippet' }
            ]
          }]
        }]
      })
    };
  };

  try {
    const provider = new DataForSeoSearchProvider({ mode: 'live', login: 'test-login', password: 'test-password' });
    const registry = new SearchProviderRegistry({ providers: [provider] });
    const results = await registry.search('SEO tools', { depth: 10 });

    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/serp\/google\/organic\/live\/advanced$/);
    const requestBody = JSON.parse(calls[0].options.body);
    assert.equal(requestBody.length, 1);
    assert.deepEqual(requestBody[0], {
      keyword: 'SEO tools',
      language_code: 'en',
      location_code: 2840,
      device: 'desktop',
      depth: 10
    });
    assert.equal(calls[0].options.headers.authorization, `Basic ${Buffer.from('test-login:test-password').toString('base64')}`);
    assert.equal(results.length, 1);
    assert.equal(results[0].domain, 'example.com');
    assert.equal(provider.getMetadata().apiStatus, 'success');
    assert.equal(provider.getMetadata().estimatedCost, 0.002);
    assert.equal(provider.getMetadata().diagnostics.taskCost, 0.002);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('DataForSEO task errors expose safe diagnostics without credentials', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      status_code: 20000,
      status_message: 'Request accepted',
      tasks_count: 1,
      tasks_error: 1,
      tasks: [{
        status_code: 40100,
        status_message: 'Invalid login or password',
        cost: 0.001,
        result: []
      }]
    })
  });

  try {
    const provider = new DataForSeoSearchProvider({ mode: 'live', login: 'safe-login', password: 'safe-password' });
    await assert.rejects(
      () => provider.search('SEO tools'),
      (error) => {
        assert.equal(error.message, 'DataForSEO API returned an error.');
        assert.deepEqual(error.diagnostics, {
          httpStatus: 200,
          topLevelStatusCode: 20000,
          topLevelStatusMessage: 'Request accepted',
          taskStatusCode: 40100,
          taskStatusMessage: 'Invalid login or password',
          taskCost: 0.001,
          tasksCount: 1,
          tasksError: 1
        });
        assert.equal(error.message.includes('safe-password'), false);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
