import { BaseAgent } from '../base-agent.js';

const opportunityCategories = [
  'directories',
  'AI tool directories',
  'startup directories',
  'guest posts',
  'resource pages',
  'competitor backlink targets',
  'communities'
];

function buildSearchQueries(input, category) {
  const keywordSummary = input.keywords.slice(0, 3).join(' ');
  const location = input.targetCountry.toLowerCase();

  const categoryQueries = {
    directories: [
      `${input.projectName} ${location} directory`,
      `${keywordSummary} directory ${location}`
    ],
    'AI tool directories': [
      `${input.projectName} ai tools directory`,
      `ai tool directory ${keywordSummary}`
    ],
    'startup directories': [
      `${input.projectName} startup directory`,
      `startup directory ${input.projectName}`
    ],
    'guest posts': [
      `${keywordSummary} write for us`,
      `${keywordSummary} guest post`
    ],
    'resource pages': [
      `${keywordSummary} resources`,
      `${keywordSummary} useful resources`
    ],
    'competitor backlink targets': [
      `${input.projectName} competitors backlinks`,
      `${input.competitors?.[0] || 'competitor'} backlinks`
    ],
    communities: [
      `${keywordSummary} community`,
      `${keywordSummary} forum ${location}`
    ]
  };

  return categoryQueries[category] || [];
}

function buildPriority(category) {
  const priorities = {
    directories: 7,
    'AI tool directories': 8,
    'startup directories': 6,
    'guest posts': 9,
    'resource pages': 8,
    'competitor backlink targets': 7,
    communities: 5
  };

  return priorities[category] || 5;
}

function buildWeeklyPlan(input) {
  return [
    {
      day: 'Monday',
      focus: 'Prepare the project brief and compile keyword-based opportunity themes.'
    },
    {
      day: 'Tuesday',
      focus: 'Draft a list of directories and community targets for the target market.'
    },
    {
      day: 'Wednesday',
      focus: 'Identify guest post and resource page targets aligned to the niche.'
    },
    {
      day: 'Thursday',
      focus: 'Review competitor backlink targets and prioritize the most relevant opportunities.'
    },
    {
      day: 'Friday',
      focus: 'Finalize outreach templates and define the next week’s execution checklist.'
    }
  ];
}

function buildRiskNotes() {
  return [
    'Avoid spammy link schemes and low-quality directories.',
    'Prioritize relevance, topical fit, and editorial quality over volume.',
    'Do not pursue manipulative or irrelevant community links.'
  ];
}

export class BacklinkAgent extends BaseAgent {
  constructor() {
    super({
      name: 'BacklinkAgent',
      description: 'Creates a deterministic backlink planning blueprint without scraping or third-party APIs.'
    });
  }

  validateInput(input) {
    const validated = super.validateInput(input);

    const requiredFields = ['keywords'];
    const missingFields = requiredFields.filter((field) => !(field in validated));

    if (missingFields.length > 0) {
      throw new Error(`BacklinkAgent is missing required fields: ${missingFields.join(', ')}`);
    }

    if (!Array.isArray(validated.keywords) || validated.keywords.length === 0) {
      throw new Error('keywords must be a non-empty array.');
    }

    return validated;
  }

  async execute(input, context = {}) {
    const project = context?.project || null;
    const normalizedInput = {
      projectName: input.projectName || project?.projectName || 'Untitled Project',
      website: input.website || project?.websiteUrl || 'https://example.com',
      keywords: input.keywords || [],
      targetCountry: input.targetCountry || project?.targetCountry || 'Global',
      niche: input.niche || project?.industry || 'general SEO',
      competitors: input.competitors || project?.competitors || []
    };

    const baseResult = {
      projectSummary: {
        projectName: normalizedInput.projectName,
        website: normalizedInput.website,
        targetCountry: normalizedInput.targetCountry,
        niche: normalizedInput.niche,
        seedKeywords: normalizedInput.keywords,
        competitors: normalizedInput.competitors
      },
      opportunityPlan: opportunityCategories.map((category) => ({
        category,
        searchQueries: buildSearchQueries(normalizedInput, category),
        priorityScore: buildPriority(category)
      })),
      weeklyExecutionPlan: buildWeeklyPlan(normalizedInput),
      riskNotes: buildRiskNotes(),
      nextRecommendedAction: 'Create outreach templates and prepare a target list for the highest-priority categories.'
    };

    if (context?.prospectService && typeof context.prospectService.createProspect === 'function') {
      const normalizedProjectName = normalizedInput.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const prospectCandidates = [
        {
          websiteUrl: `https://www.${normalizedProjectName}.com`,
          category: 'directories',
          source: 'backlink-planning',
          priority: 'high',
          status: 'new',
          notes: 'Suggested directory prospect from backlink planning.'
        },
        {
          websiteUrl: `https://www.${normalizedProjectName}.org`,
          category: 'guest posts',
          source: 'backlink-planning',
          priority: 'medium',
          status: 'new',
          notes: 'Suggested guest post prospect from backlink planning.'
        }
      ];

      const savedProspects = [];

      for (const prospect of prospectCandidates) {
        try {
          const saved = await context.prospectService.createProspect(prospect);
          savedProspects.push(saved);
        } catch (error) {
          savedProspects.push({ success: false, error: error.message, prospect });
        }
      }

      return {
        ...baseResult,
        persistedProspects: savedProspects
      };
    }

    return baseResult;
  }

  formatResult(result) {
    return {
      agent: this.name,
      status: 'planning-ready',
      result
    };
  }
}
