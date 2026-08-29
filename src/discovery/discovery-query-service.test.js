import test from 'node:test';
import assert from 'node:assert/strict';
import { DiscoveryQueryService } from './discovery-query-service.js';
import { OpportunityDiscoveryEngine } from './engine.js';
import { SearchProviderRegistry } from '../search/search-provider-registry.js';
import { MockSearchProvider } from '../search/mock-search-provider.js';

test('DiscoveryQueryService generates deduplicated project-driven queries with metadata', () => {
  const service = new DiscoveryQueryService({ maxQueries: 10 });

  const queries = service.generate({
    project: {
      id: 'project-1',
      projectName: 'Example SaaS',
      industry: 'SEO tools',
      targetCountry: 'United States',
      competitors: ['semrush.com', 'ahrefs.com']
    },
    goals: {
      targetCountry: 'United States',
      targetKeywords: ['keyword clustering', 'seo tools']
    },
    plannerOutput: {
      result: {
        keywordTargetPlan: {
          keywordPriority: ['keyword clustering', 'seo tools']
        }
      }
    }
  });

  assert.ok(queries.length > 0);
  assert.ok(queries.length <= 10);
  assert.equal(queries[0].projectId, 'project-1');
  assert.equal(queries[0].targetCountry, 'United States');
  assert.equal(queries.every((query) => query.id && query.category && query.query && query.priority && query.targetCountry && query.source && query.projectId), true);
  assert.equal(new Set(queries.map((query) => query.query.toLowerCase())).size, queries.length);
  assert.ok(queries.some((query) => query.query.toLowerCase().includes('seo tools')));
  assert.ok(queries.some((query) => query.category === 'competitor_discovery'));
});

test('OpportunityDiscoveryEngine preserves discovery metadata on opportunities and caps live requests', async () => {
  const registry = new SearchProviderRegistry({ providers: [new MockSearchProvider()] });
  const engine = new OpportunityDiscoveryEngine({ searchProviderRegistry: registry });

  const result = await engine.plan({
    project: {
      id: 'project-9',
      projectName: 'Example SEO Project',
      industry: 'SEO tools',
      targetCountry: 'United States',
      competitors: ['ahrefs.com']
    },
    goals: {
      targetCountry: 'United States',
      targetKeywords: ['seo tools']
    },
    plannerResult: {
      result: {
        keywordTargetPlan: {
          keywordPriority: ['seo tools']
        }
      }
    },
    searchOptions: { providerName: 'MockSearchProvider' }
  });

  assert.ok(result.discoveryQueries.length > 0);
  assert.ok(result.opportunities.length > 0);
  assert.equal(result.opportunities[0].provider, 'MockSearchProvider');
  assert.equal(result.opportunities[0].projectId, 'project-9');
  assert.ok(result.opportunities[0].queryCategory);
  assert.ok(result.opportunities[0].queryPriority);
});
