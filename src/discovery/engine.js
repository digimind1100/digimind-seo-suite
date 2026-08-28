import { SearchProviderRegistry } from '../search/search-provider-registry.js';

const DISCOVERY_CATEGORIES = [
  {
    key: 'ai_directories',
    label: 'AI directories',
    description: 'Directories focused on AI tools and software listings.'
  },
  {
    key: 'startup_directories',
    label: 'startup directories',
    description: 'Startup and SaaS listing platforms.'
  },
  {
    key: 'business_directories',
    label: 'business directories',
    description: 'General business and company listing directories.'
  },
  {
    key: 'career_blogs',
    label: 'career blogs',
    description: 'Career advice and resume-related content publishers.'
  },
  {
    key: 'hr_blogs',
    label: 'HR blogs',
    description: 'Human resources blogs and recruitment content outlets.'
  },
  {
    key: 'university_resource_pages',
    label: 'university resource pages',
    description: 'Academic resource pages that may link to helpful tools.'
  },
  {
    key: 'job_portals',
    label: 'job portals',
    description: 'Employment platforms that may accept tool and resource mentions.'
  },
  {
    key: 'competitor_backlink_targets',
    label: 'competitor backlink targets',
    description: 'Sites that already link to similar competitors.'
  },
  {
    key: 'communities',
    label: 'communities',
    description: 'Communities, forums, and discussion groups relevant to the niche.'
  },
  {
    key: 'profile_backlinks',
    label: 'profile backlinks',
    description: 'Profile-based listings that can provide lightweight backlinks.'
  }
];

function buildQueryTemplates(input) {
  const keywordSeed = input.keywords?.slice(0, 3).join(' ') || input.niche || 'seo';
  const location = input.targetCountry || 'global';

  return DISCOVERY_CATEGORIES.map((category) => ({
    category: category.key,
    label: category.label,
    template: buildTemplate(category.key, input.projectName, keywordSeed, location)
  }));
}

function buildTemplate(categoryKey, projectName, keywordSeed, location) {
  const normalizedProject = projectName || 'project';
  const normalizedKeywords = keywordSeed || 'keyword';

  const templates = {
    ai_directories: `${normalizedProject} ${normalizedKeywords} ai tools directory`,
    startup_directories: `${normalizedProject} startup directory ${location}`,
    business_directories: `${normalizedProject} business directory ${location}`,
    career_blogs: `${normalizedKeywords} career advice blog`,
    hr_blogs: `${normalizedKeywords} HR blog`,
    university_resource_pages: `${normalizedKeywords} university resource page`,
    job_portals: `${normalizedKeywords} job portal`,
    competitor_backlink_targets: `${normalizedProject} competitor backlinks`,
    communities: `${normalizedKeywords} community ${location}`,
    profile_backlinks: `${normalizedKeywords} profile backlink`
  };

  return templates[categoryKey] || `${normalizedProject} ${normalizedKeywords}`;
}

function buildExampleQueries(templates) {
  return templates.map((item) => ({
    category: item.category,
    exampleQuery: item.template
  }));
}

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
    'notes'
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
  return input.plannerResult?.result
    || input.plannerResult?.output?.result
    || input.plannerOutput?.result
    || input.plannerOutput?.output?.result
    || {};
}

function buildDiscoveryQueries(input) {
  const plannerResult = getPlannerResult(input);
  const plannerKeywords = plannerResult.keywordTargetPlan?.keywordPriority
    || plannerResult.goalContext?.targetKeywords
    || [];
  const keywords = input.keywords?.length ? input.keywords : plannerKeywords;
  const templates = buildQueryTemplates({ ...input, keywords });

  return templates.map((template) => ({
    category: template.category,
    query: template.template
  }));
}

function deduplicateResults(results) {
  const seenDomains = new Set();
  const seenUrls = new Set();

  return results.filter((result) => {
    const domain = result.domain.toLowerCase();
    const url = result.url.toLowerCase();

    if (seenDomains.has(domain) || seenUrls.has(url)) {
      return false;
    }

    seenDomains.add(domain);
    seenUrls.add(url);
    return true;
  });
}

function buildOpportunities(results) {
  return results.map((result) => ({
    title: result.title,
    domain: result.domain,
    url: result.url,
    category: result.category,
    source: result.source,
    query: result.query,
    notes: result.snippet
  }));
}

export class OpportunityDiscoveryEngine {
  constructor({ searchProviderRegistry } = {}) {
    this.name = 'OpportunityDiscoveryEngine';
    this.searchProviderRegistry = searchProviderRegistry || new SearchProviderRegistry();
  }

  async plan(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('Discovery input must be an object.');
    }

    const templates = buildQueryTemplates({ ...input, keywords: input.keywords?.length ? input.keywords : getPlannerResult(input).keywordTargetPlan?.keywordPriority || [] });
    const discoveryQueries = buildDiscoveryQueries(input);
    const searchResults = [];
    const warnings = [];

    if (Array.isArray(input.searchResults)) {
      searchResults.push(...input.searchResults);
    } else {
      for (const discoveryQuery of discoveryQueries) {
        try {
          const results = await this.searchProviderRegistry.search(discoveryQuery.query, input.searchOptions || {});
          searchResults.push(...results.map((result) => ({
            ...result,
            category: discoveryQuery.category,
            query: result.query || discoveryQuery.query
          })));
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
        projectName: input.projectName || 'Unknown Project',
        website: input.website || '',
        niche: input.niche || '',
        targetCountry: input.targetCountry || 'global',
        keywords: input.keywords || []
      },
      discoveryCategories: DISCOVERY_CATEGORIES.map((category) => ({
        key: category.key,
        label: category.label,
        description: category.description
      })),
      searchQueryTemplates: templates,
      exampleGeneratedQueries: buildExampleQueries(templates),
      discoveryQueries,
      searchProvider: this.searchProviderRegistry.getProviderMetadata()?.provider || this.searchProviderRegistry.getDefaultProvider()?.providerName || null,
      searchProviderMetadata: this.searchProviderRegistry.getProviderMetadata(),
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
