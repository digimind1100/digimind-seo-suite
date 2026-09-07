import { SearchProviderRegistry } from '../search/search-provider-registry.js';
import { DiscoveryQueryService } from './discovery-query-service.js';

const DISCOVERY_CATEGORIES = [
  {
    key: 'competitor_discovery',
    label: 'Competitor discovery',
    description: 'Identify alternate competitors, category leaders, and industry context.'
  },
  {
    key: 'guest_post',
    label: 'Guest post',
    description: 'Find editorial and contributor opportunities in the niche.'
  },
  {
    key: 'resource_page',
    label: 'Resource page',
    description: 'Identify resource pages and educational link opportunities.'
  },
  {
    key: 'directory',
    label: 'Directory',
    description: 'Find relevant directories and listing opportunities.'
  },
  {
    key: 'backlink_opportunity',
    label: 'Backlink opportunity',
    description: 'Target backlink profile gaps and niche authority sources.'
  },
  {
    key: 'industry_content',
    label: 'Industry content',
    description: 'Surface content targets, resource hubs, and topical publishers.'
  }
];

function buildRecommendedProspectFields() {
  return [
    'websiteUrl',
    'category',
    'source',
    'contactEmail',
    'contactPage',
    'targetPage',
    'anchorText',
    'priority',
    'notes',
    'query',
    'queryCategory',
    'queryPriority',
    'provider',
    'projectId'
  ];
}

function buildExpectedOpportunityTypes() {
  return [
    'directory submission',
    'guest post',
    'resource page mention',
    'profile backlink',
    'community contribution',
    'competitor link gap opportunity'
  ];
}

function buildRiskWarnings() {
  return [
    'Avoid spammy directories and low-trust link farms.',
    'Prioritize relevance and editorial quality over volume.',
    'Do not rely on manipulative profile-only links as the main strategy.'
  ];
}

function buildNextActionSuggestions() {
  return [
    'Create a shortlist of the highest-value directory and resource targets.',
    'Prepare outreach templates for guest posts and profile-style opportunities.',
    'Review competitor link targets before launching manual outreach.'
  ];
}

function getPlannerResult(input) {
  return input?.plannerResult?.result
    || input?.plannerResult?.output?.result
    || input?.plannerOutput?.result
    || input?.plannerOutput?.output?.result
    || {};
}

function getProjectContext(input) {
  if (input?.project && typeof input.project === 'object' && !Array.isArray(input.project)) {
    return input.project;
  }

  return {
    id: input?.projectId || input?.id || 'project-unknown',
    projectName: input?.projectName || input?.projectName || 'Unknown Project',
    industry: input?.industry || input?.niche || 'SEO',
    domain: input?.domain || input?.website || '',
    targetCountry: input?.targetCountry || 'Global',
    competitors: Array.isArray(input?.competitors) ? input.competitors : [],
    goals: input?.goals || {}
  };
}

function normalizeSearchResult(result, query, providerName, projectId) {
  const normalized = {
    ...result,
    title: result?.title || '',
    url: result?.url || result?.link || '',
    domain: result?.domain || '',
    snippet: result?.snippet || result?.description || '',
    source: result?.source || providerName || 'SearchProvider',
    provider: result?.provider || providerName || result?.source || 'SearchProvider',
    query: result?.query || query?.query || query || '',
    category: result?.category || query?.legacyCategory || query?.category || result?.queryCategory || '',
    queryCategory: result?.queryCategory || query?.category || '',
    queryPriority: result?.queryPriority || query?.priority || 'medium',
    projectId: result?.projectId || projectId || ''
  };

  if (!normalized.domain && normalized.url) {
    try {
      normalized.domain = new URL(normalized.url).hostname.toLowerCase();
    } catch {
      normalized.domain = '';
    }
  }

  return normalized;
}

function deduplicateResults(results) {
  const seenDomains = new Set();
  const seenUrls = new Set();

  return results.filter((result) => {
    const domain = String(result?.domain || '').toLowerCase();
    const url = String(result?.url || '').toLowerCase();

    if ((domain && seenDomains.has(domain)) || (url && seenUrls.has(url))) {
      return false;
    }

    if (domain) seenDomains.add(domain);
    if (url) seenUrls.add(url);
    return true;
  });
}

function buildOpportunities(results) {
  return results.map((result) => ({
    title: result.title || '',
    domain: result.domain || '',
    url: result.url || '',
    notes: result.snippet || result.description || '',
    category: result.category || result.queryCategory || '',
    query: result.query || '',
    queryCategory: result.queryCategory || result.category || '',
    queryPriority: result.queryPriority || result.priority || 'medium',
    provider: result.provider || result.source || '',
    projectId: result.projectId || '',
    source: result.source || result.provider || ''
  }));
}

export class OpportunityDiscoveryEngine {
  constructor({ searchProviderRegistry, discoveryQueryService } = {}) {
    this.name = 'OpportunityDiscoveryEngine';
    this.searchProviderRegistry = searchProviderRegistry || new SearchProviderRegistry();
    this.discoveryQueryService = discoveryQueryService || new DiscoveryQueryService();
  }

  async plan(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('Discovery input must be an object.');
    }

    const project = getProjectContext(input);
    const goals = input.goals || project.goals || {};
    const plannerResult = getPlannerResult(input);
    const warnings = [];

    if (!project || typeof project !== 'object') {
      throw new Error('Discovery input requires a project object.');
    }

    if (!goals || typeof goals !== 'object') {
      warnings.push({
        code: 'GOALS_MISSING',
        message: 'No SEO goals were provided. Discovery queries will be generated from project context only.'
      });
    }

    const discoveryQueries = this.discoveryQueryService.generate({
      project,
      goals,
      plannerOutput: plannerResult || input.plannerOutput || {}
    });

    if (discoveryQueries.length === 0) {
      warnings.push({
        code: 'NO_DISCOVERY_QUERIES',
        message: 'No discovery queries were generated for this project.'
      });

      return {
        projectSummary: {
          projectId: project.id || '',
          projectName: project.projectName || 'Unknown Project',
          website: project.websiteUrl || project.domain || '',
          niche: project.industry || '',
          targetCountry: project.targetCountry || 'Global',
          keywords: Array.isArray(goals?.targetKeywords) ? goals.targetKeywords : []
        },
        discoveryCategories: DISCOVERY_CATEGORIES,
        searchQueryTemplates: [],
        exampleGeneratedQueries: [],
        discoveryQueries: [],
        searchProvider: null,
        searchProviderMetadata: null,
        searchResults: [],
        opportunities: [],
        recommendedProspectFields: buildRecommendedProspectFields(),
        expectedOpportunityTypes: buildExpectedOpportunityTypes(),
        riskWarnings: buildRiskWarnings(),
        nextActionSuggestions: buildNextActionSuggestions(),
        warnings
      };
    }

    const providerName = input.searchOptions?.providerName || this.searchProviderRegistry.getDefaultProvider()?.providerName || null;
    if (!providerName) {
      throw new Error('No available search provider is registered.');
    }

    const provider = this.searchProviderRegistry.getProvider(providerName);
    if (!provider) {
      throw new Error(`Search provider not found: ${providerName}.`);
    }

    const liveMode = provider?.mode === 'live';
    const maxAllowedQueries = liveMode ? this.discoveryQueryService.maxLiveQueries : this.discoveryQueryService.maxQueries;
    const querySubset = discoveryQueries.slice(0, Math.max(1, maxAllowedQueries));

    let searchResults = [];
    if (Array.isArray(input.searchResults)) {
      searchResults = input.searchResults.map((result) => normalizeSearchResult(result, null, providerName, project.id || ''));
    } else {
      for (const discoveryQuery of querySubset) {
        try {
          const results = await this.searchProviderRegistry.search(discoveryQuery.query, {
            ...(input.searchOptions || {}),
            providerName
          });

          searchResults.push(...results.map((result) => normalizeSearchResult(result, discoveryQuery, providerName, project.id || '')));
        } catch (error) {
          warnings.push({
            code: 'SEARCH_PROVIDER_FAILED',
            query: discoveryQuery.query,
            message: error.message
          });
        }
      }
    }

    const normalizedResults = deduplicateResults(searchResults);

    return {
      projectSummary: {
        projectId: project.id || '',
        projectName: project.projectName || 'Unknown Project',
        website: project.websiteUrl || project.domain || '',
        niche: project.industry || '',
        targetCountry: project.targetCountry || goals.targetCountry || 'Global',
        keywords: Array.isArray(goals?.targetKeywords) ? goals.targetKeywords : []
      },
      discoveryCategories: DISCOVERY_CATEGORIES,
      searchQueryTemplates: discoveryQueries.map((query) => ({
        category: query.category,
        priority: query.priority,
        template: query.query
      })),
      exampleGeneratedQueries: discoveryQueries.map((query) => ({
        category: query.category,
        exampleQuery: query.query,
        priority: query.priority
      })),
      discoveryQueries,
      searchProvider: providerName,
      searchProviderMetadata: this.searchProviderRegistry.getProviderMetadata(providerName),
      searchResults: normalizedResults,
      opportunities: buildOpportunities(normalizedResults),
      recommendedProspectFields: buildRecommendedProspectFields(),
      expectedOpportunityTypes: buildExpectedOpportunityTypes(),
      riskWarnings: buildRiskWarnings(),
      nextActionSuggestions: buildNextActionSuggestions(),
      warnings
    };
  }
}

