import { DataForSeoSearchProvider } from './dataforseo-search-provider.js';
import { MockSearchProvider } from './mock-search-provider.js';
import { SearchProviderRegistry } from './search-provider-registry.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';

async function main() {
  const registry = new SearchProviderRegistry();
  const mockProvider = new MockSearchProvider();
  const liveEnabled = (process.env.DATAFORSEO_MODE || 'mock').toLowerCase() === 'live';
  const dataForSeoProvider = new DataForSeoSearchProvider({ mode: liveEnabled ? 'live' : 'mock' });
  registry.registerProvider(mockProvider);
  registry.registerProvider(dataForSeoProvider);

  let normalizedResults = [];
  let liveModeError = null;
  let instructions = null;
  if (!liveEnabled) {
    instructions = 'Live mode is disabled. Set DATAFORSEO_MODE=live with credentials to run one controlled request.';
    normalizedResults = registry.search('SEO tools', { providerName: dataForSeoProvider.providerName, depth: 10 });
  } else {
    try {
      normalizedResults = await registry.search('SEO tools', {
        providerName: dataForSeoProvider.providerName,
        depth: 10
      });
    } catch (error) {
      liveModeError = error.message;
    }
  }

  const discovery = await new OpportunityDiscoveryEngine({ searchProviderRegistry: registry }).plan({
    projectName: 'Generic SEO Project',
    niche: 'SEO operations',
    targetCountry: 'Global',
    keywords: ['workflow automation', 'seo operations'],
    searchResults: normalizedResults.map((result) => ({ ...result, category: 'search_result' }))
  });

  const mockResults = registry.search('mock provider check', { providerName: mockProvider.providerName });

  console.log(JSON.stringify({
    providers: registry.listProviders(),
    modeInstructions: instructions,
    dataForSeoResults: discovery.searchResults,
    discoveryOpportunities: discovery.opportunities,
    dataForSeoMetadata: dataForSeoProvider.getMetadata(),
    mockProviderStillWorks: {
      provider: mockProvider.providerName,
      resultsReturned: mockResults.length
    },
    liveModeCredentialFailure: liveModeError,
    errors: []
  }, null, 2));
}

main();
