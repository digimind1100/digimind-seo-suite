import { MockSearchProvider } from './mock-search-provider.js';
import { SearchProviderRegistry } from './search-provider-registry.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';

async function main() {
  const registry = new SearchProviderRegistry();
  const provider = new MockSearchProvider();
  registry.registerProvider(provider);

  const plannerResult = {
    result: {
      keywordTargetPlan: {
        keywordPriority: ['workflow automation', 'seo operations']
      }
    }
  };
  const engine = new OpportunityDiscoveryEngine({ searchProviderRegistry: registry });
  const discovery = await engine.plan({
    projectName: 'Generic SEO Project',
    website: 'https://project.example',
    niche: 'SEO operations',
    targetCountry: 'Global',
    plannerResult
  });

  let unknownProviderError = null;
  try {
    registry.search('unknown provider check', { providerName: 'MissingProvider' });
  } catch (error) {
    unknownProviderError = error.message;
  }

  console.log(JSON.stringify({
    providerMetadata: registry.listProviders(),
    defaultProvider: registry.getDefaultProvider()?.providerName || null,
    queriesExecuted: discovery.discoveryQueries,
    normalizedSearchResults: discovery.searchResults,
    deduplication: {
      rawResultCount: discovery.discoveryQueries.length * 3,
      normalizedResultCount: discovery.searchResults.length,
      duplicateCount: discovery.discoveryQueries.length * 3 - discovery.searchResults.length
    },
    discoveryOpportunities: discovery.opportunities,
    unknownProviderFailure: unknownProviderError,
    warnings: discovery.warnings,
    errors: []
  }, null, 2));
}

main();
