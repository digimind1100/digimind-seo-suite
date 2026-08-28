import { DataForSeoSearchProvider } from './dataforseo-search-provider.js';
import { SearchProviderRegistry } from './search-provider-registry.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';

async function main() {
  const liveEnabled = (process.env.DATAFORSEO_MODE || 'mock').toLowerCase() === 'live';

  if (!liveEnabled) {
    console.log(JSON.stringify({
      mode: process.env.DATAFORSEO_MODE || 'mock',
      liveModeDisabled: 'Set DATAFORSEO_MODE=live to enable one controlled DataForSEO SERP request.',
      requestsMade: 0,
      errors: []
    }, null, 2));
    return;
  }

  const provider = new DataForSeoSearchProvider({ mode: 'live' });
  const registry = new SearchProviderRegistry();
  registry.registerProvider(provider);

  try {
    const results = await registry.search('SEO tools', {
      providerName: provider.providerName,
      depth: 10
    });
    const discovery = await new OpportunityDiscoveryEngine({ searchProviderRegistry: registry }).plan({
      projectName: 'Controlled Live Search Test',
      niche: 'SEO tools',
      searchResults: results
    });

    console.log(JSON.stringify({
      normalizedResults: results,
      discoveryOpportunities: discovery.opportunities,
      metadata: provider.getMetadata(),
      errors: []
    }, null, 2));
  } catch (error) {
    console.log(JSON.stringify({
      normalizedResults: [],
      metadata: provider.getMetadata(),
      errors: [{
        code: error.code || 'DATAFORSEO_LIVE_REQUEST_FAILED',
        message: error.message,
        diagnostics: error.diagnostics || provider.getMetadata().diagnostics
      }]
    }, null, 2));
    process.exitCode = 1;
  }
}

main();