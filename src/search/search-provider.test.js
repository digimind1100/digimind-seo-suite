import test from 'node:test';
import assert from 'node:assert/strict';
import { MockSearchProvider } from './mock-search-provider.js';
import { SearchProviderRegistry } from './search-provider-registry.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';

test('search provider registry selects the mock provider and normalizes results', () => {
  const registry = new SearchProviderRegistry();
  registry.registerProvider(new MockSearchProvider());

  const results = registry.search('workflow automation directory');

  assert.equal(registry.getDefaultProvider().providerName, 'MockSearchProvider');
  assert.equal(results.length, 3);
  assert.deepEqual(Object.keys(results[0]), ['title', 'url', 'domain', 'snippet', 'position', 'source', 'query']);
  assert.equal(results[0].source, 'MockSearchProvider');
  assert.equal(results[0].query, 'workflow automation directory');
  assert.throws(() => registry.search('query', { providerName: 'MissingProvider' }), /not found/i);

  const unavailableRegistry = new SearchProviderRegistry({ providers: [new MockSearchProvider({ available: false })] });
  assert.throws(() => unavailableRegistry.search('query'), /no available/i);
});

test('discovery engine searches through the registry and deduplicates results', async () => {
  const registry = new SearchProviderRegistry({ providers: [new MockSearchProvider()] });
  const engine = new OpportunityDiscoveryEngine({ searchProviderRegistry: registry });
  const result = await engine.plan({
    projectName: 'Generic SEO Project',
    niche: 'SEO operations',
    targetCountry: 'Global',
    plannerResult: {
      result: {
        keywordTargetPlan: {
          keywordPriority: ['workflow automation']
        }
      }
    }
  });

  assert.equal(result.discoveryQueries.length, 10);
  assert.equal(result.searchResults.length, 3);
  assert.equal(result.opportunities.length, 3);
  assert.equal(result.opportunities[0].category, 'ai_directories');
  assert.equal(result.warnings.length, 0);
});
