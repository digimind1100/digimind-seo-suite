import { SearchProviderRegistry } from '../search/search-provider-registry.js';
import { MockSearchProvider } from '../search/mock-search-provider.js';
import { DataForSeoSearchProvider } from '../search/dataforseo-search-provider.js';
import { PlannerAgent } from '../agents/planner/index.js';
import { OpportunityDiscoveryEngine } from './engine.js';
import { DiscoveryQueryService } from './discovery-query-service.js';

function buildSampleProject() {
  return {
    id: 'project-live-discovery-1',
    organizationName: 'DigiMind Labs',
    projectName: 'Example SEO Campaign',
    domain: 'example.com',
    websiteUrl: 'https://example.com',
    industry: 'SEO tools',
    language: 'en',
    targetCountry: 'United States',
    competitors: ['semrush.com', 'ahrefs.com'],
    goals: {
      targetMonthlyTraffic: 1500,
      targetMonthlyBacklinks: 8,
      targetAuthorityScore: 35,
      targetKeywords: ['seo tools', 'keyword clustering', 'content strategy'],
      targetCountry: 'United States',
      timeframeMonths: 3
    }
  };
}

async function main() {
  const project = buildSampleProject();
  const planner = new PlannerAgent();
  const planningResult = await planner.execute({}, { project });
  const queryService = new DiscoveryQueryService({ maxQueries: 10, maxLiveQueries: 1 });
  const queries = queryService.generate({
    project,
    goals: project.goals,
    plannerOutput: { result: planningResult }
  });

  const providerMode = (process.env.DATAFORSEO_MODE || 'mock').toLowerCase();
  const registry = new SearchProviderRegistry();
  const mockProvider = new MockSearchProvider();
  const dataForSeoProvider = new DataForSeoSearchProvider({ mode: providerMode === 'live' ? 'live' : 'mock' });
  registry.registerProvider(mockProvider);
  registry.registerProvider(dataForSeoProvider);

  const selectedProviderName = providerMode === 'live' ? dataForSeoProvider.providerName : mockProvider.providerName;
  const selectedQuery = queries[0];

  console.log(JSON.stringify({
    projectId: project.id,
    mode: providerMode,
    plannerSummary: {
      projectName: planningResult.projectSummary?.projectName,
      recommendations: planningResult.recommendedDiscoveryCategories,
      keywordPriority: planningResult.keywordTargetPlan?.keywordPriority || []
    },
    generatedQueries: queries,
    highestPriorityQuery: selectedQuery,
    providerSelection: selectedProviderName,
    liveRequestLimit: providerMode === 'live' ? queryService.maxLiveQueries : 'not-applicable'
  }, null, 2));

  if (!selectedQuery) {
    console.log(JSON.stringify({ errors: [{ code: 'NO_QUERY', message: 'No discovery query was generated.' }] }, null, 2));
    return;
  }

  const engine = new OpportunityDiscoveryEngine({ searchProviderRegistry: registry, discoveryQueryService: queryService });

  try {
    const result = await engine.plan({
      project,
      goals: project.goals,
      plannerResult: { result: planningResult },
      searchOptions: { providerName: selectedProviderName, depth: 10 }
    });

    console.log(JSON.stringify({
      queryCount: result.discoveryQueries.length,
      provider: result.searchProvider,
      providerMetadata: result.searchProviderMetadata,
      requestCount: result.searchProviderMetadata?.requests || 0,
      opportunities: result.opportunities,
      warnings: result.warnings,
      errors: []
    }, null, 2));
  } catch (error) {
    console.log(JSON.stringify({
      provider: selectedProviderName,
      errors: [{
        code: error.code || 'DISCOVERY_ERROR',
        message: error.message,
        diagnostics: error.diagnostics || null
      }]
    }, null, 2));
    process.exitCode = 1;
  }
}

main();
