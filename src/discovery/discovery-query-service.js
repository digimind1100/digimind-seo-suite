const DEFAULT_QUERY_CATEGORIES = [
  'competitor_discovery',
  'guest_post',
  'resource_page',
  'directory',
  'backlink_opportunity',
  'industry_content'
];

const PRIORITY_BY_CATEGORY = {
  competitor_discovery: 'high',
  guest_post: 'high',
  backlink_opportunity: 'high',
  resource_page: 'medium',
  directory: 'medium',
  industry_content: 'medium'
};

const LEGACY_CATEGORY_ALIASES = {
  competitor_discovery: 'ai_directories'
};

function normalizeText(value) {
  return String(value ?? '').trim();
}

function dedupe(values) {
  return Array.from(new Set(values.map((value) => String(value).trim()).filter(Boolean)));
}

function normalizeKeywords(values) {
  if (!Array.isArray(values)) {
    return [];
  }

  return dedupe(values.map((value) => normalizeText(value).replace(/\s+/g, ' ')).filter(Boolean));
}

function getPlannerResult(input) {
  return input?.plannerResult?.result
    || input?.plannerResult?.output?.result
    || input?.plannerOutput?.result
    || input?.plannerOutput?.output?.result
    || {};
}

function getProjectId(project) {
  if (!project || typeof project !== 'object') {
    return 'project-unknown';
  }

  return normalizeText(project.id || project.projectId || project.project?.id || project.project?.projectId || 'project-unknown');
}

function getTargetCountry(project, goals) {
  return normalizeText(goals?.targetCountry || project?.targetCountry || project?.country || 'Global') || 'Global';
}

function getKeywords(project, goals, plannerOutput) {
  const plannerResult = getPlannerResult({ plannerResult: plannerOutput });
  const plannerKeywords = Array.isArray(plannerResult?.keywordTargetPlan?.keywordPriority)
    ? plannerResult.keywordTargetPlan.keywordPriority
    : [];

  const keywordSet = [
    ...(Array.isArray(goals?.targetKeywords) ? goals.targetKeywords : []),
    ...(Array.isArray(project?.keywords) ? project.keywords : []),
    ...plannerKeywords
  ];

  return normalizeKeywords(keywordSet).slice(0, 6);
}

function getCompetitors(project) {
  return normalizeKeywords(Array.isArray(project?.competitors) ? project.competitors : []);
}

function buildQueryValue(category, { industry, keyword, competitor, location }) {
  const industryName = normalizeText(industry) || 'seo';
  const keywordName = normalizeText(keyword) || industryName;
  const competitorName = normalizeText(competitor) || 'competitor';
  const normalizedLocation = normalizeText(location) || 'global';

  const templates = {
    competitor_discovery: [
      `${competitorName} alternatives`,
      `${industryName} alternatives`,
      `${keywordName} alternatives`,
      `${competitorName} ${keywordName} alternatives`
    ],
    guest_post: [
      `${industryName} guest post`,
      `${keywordName} guest post`,
      `${industryName} write for us`,
      `${keywordName} write for us`
    ],
    resource_page: [
      `${industryName} resources`,
      `${keywordName} resources`,
      `${industryName} resource page`,
      `${keywordName} resource page`
    ],
    directory: [
      `${industryName} directory`,
      `${keywordName} directory`,
      `${industryName} ${normalizedLocation} directory`,
      `${keywordName} ${normalizedLocation} directory`
    ],
    backlink_opportunity: [
      `${industryName} backlinks`,
      `${keywordName} backlinks`,
      `${competitorName} backlink profile`,
      `${keywordName} ${competitorName} backlinks`
    ],
    industry_content: [
      `${industryName} content ideas`,
      `${industryName} article topics`,
      `${keywordName} industry resources`,
      `${industryName} ${normalizedLocation} content`
    ]
  };

  return templates[category] || [`${keywordName} ${category}`];
}

function toQueryId(projectId, category, query) {
  const safeText = String(query || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'query';
  return `${projectId}-${category}-${safeText}`;
}

export class DiscoveryQueryService {
  constructor({ maxQueries = 10, maxLiveQueries = 1, source = 'DiscoveryQueryService' } = {}) {
    this.maxQueries = Number.isFinite(Number(maxQueries)) ? Math.max(1, Number(maxQueries)) : 10;
    this.maxLiveQueries = Number.isFinite(Number(maxLiveQueries)) ? Math.max(1, Number(maxLiveQueries)) : 1;
    this.source = source;
  }

  generate({ project, goals, plannerOutput } = {}) {
    if (!project || typeof project !== 'object' || Array.isArray(project)) {
      throw new Error('Discovery query generation requires a project object.');
    }

    const normalizedGoals = goals && typeof goals === 'object' ? goals : project.goals || {};
    const projectId = getProjectId(project);
    const country = getTargetCountry(project, normalizedGoals);
    const keywords = getKeywords(project, normalizedGoals, plannerOutput);
    const competitors = getCompetitors(project);
    const industry = normalizeText(project.industry || normalizedGoals.industry || project.niche || 'seo');
    const primaryKeyword = keywords[0] || industry || 'seo';
    const primaryCompetitor = competitors[0] || industry || 'competitor';

    const queryList = [];
    const seen = new Set();

    for (const category of DEFAULT_QUERY_CATEGORIES) {
      const variants = buildQueryValue(category, {
        industry,
        keyword: primaryKeyword,
        competitor: primaryCompetitor,
        location: country
      });

      for (const variant of variants) {
        const query = normalizeText(variant).replace(/\s+/g, ' ');
        if (!query) {
          continue;
        }

        const lowerKey = query.toLowerCase();
        if (seen.has(lowerKey)) {
          continue;
        }

        seen.add(lowerKey);
        queryList.push({
          id: toQueryId(projectId, category, query),
          category,
          legacyCategory: LEGACY_CATEGORY_ALIASES[category] || '',
          query,
          priority: PRIORITY_BY_CATEGORY[category] || 'medium',
          targetCountry: country,
          source: this.source,
          projectId
        });
      }
    }

    const additionalQueries = normalizeKeywords(
      (Array.isArray(normalizedGoals?.targetKeywords) ? normalizedGoals.targetKeywords : [])
        .concat(Array.isArray(project?.competitors) ? project.competitors : [])
        .concat(Array.isArray(project?.keywords) ? project.keywords : [])
    ).map((keyword) => ({
      id: toQueryId(projectId, 'industry_content', keyword),
      category: 'industry_content',
      query: `${keyword} resources`,
      priority: 'medium',
      targetCountry: country,
      source: this.source,
      projectId
    }));

    for (const query of additionalQueries) {
      const lowerKey = query.query.toLowerCase();
      if (seen.has(lowerKey)) {
        continue;
      }

      seen.add(lowerKey);
      queryList.push(query);
    }

    return queryList.slice(0, this.maxQueries);
  }
}
