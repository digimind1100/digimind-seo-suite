import { DataForSeoSearchProvider } from './dataforseo-search-provider.js';
import { MockSearchProvider } from './mock-search-provider.js';
import { SearchProviderRegistry } from './search-provider-registry.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';

function main() {
  const registry = new SearchProviderRegistry();
  const mockProvider = new MockSearchProvider();
  const dataForSeoProvider = new DataForSeoSearchProvider({ mode: 'mock' });
  registry.registerProvider(mockProvider);
  registry.registerProvider(dataForSeoProvider);

  const discovery = new OpportunityDiscoveryEngine({ searchProviderRegistry: registry }).plan({
    projectName: 'Generic SEO Project',
    niche: 'SEO operations',
    targetCountry: 'Global',
    keywords: ['workflow automation', 'seo operations'],
    searchOptions: {
      providerName: dataForSeoProvider.providerName,
      location: 'Global',
      language: 'English'
    }
  });

  let liveModeError = null;
  try {
    const liveRegistry = new SearchProviderRegistry();
    const liveProvider = new DataForSeoSearchProvider({ mode: 'live', login: '', password: '' });
    liveRegistry.registerProvider(liveProvider);
    liveRegistry.search('credential check', { providerName: liveProvider.providerName });
  } catch (error) {
    liveModeError = error.message;
  }

  const mockResults = registry.search('mock provider check', { providerName: mockProvider.providerName });

  console.log(JSON.stringify({
    providers: registry.listProviders(),
    dataForSeoMockResults: discovery.searchResults,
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
