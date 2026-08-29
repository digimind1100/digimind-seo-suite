import { QualificationService } from './qualification-service.js';
import { ProspectScoringService } from './prospect-scoring-service.js';

const savedDiscoveryOpportunities = [
  {
    id: 'live-opp-1',
    domain: 'www.seotoolsguide.com',
    url: 'https://seotoolsguide.com/write-for-us',
    title: 'SEO tools write for us and guest post guidelines',
    snippet: 'A strong editorial site covering SEO tools, content strategies, and contributor opportunities.',
    query: 'SEO tools write for us',
    queryCategory: 'guest_post',
    projectId: 'project-live-qualification',
    source: 'saved-fixture',
    provider: 'DataForSeoSearchProvider'
  },
  {
    id: 'live-opp-2',
    domain: 'www.marketing-resource-hub.com',
    url: 'https://marketing-resource-hub.com/seo-resources',
    title: 'SEO resources for digital marketing teams',
    snippet: 'A curated resource page for SEO tools and digital marketing strategies.',
    query: 'SEO tools resources',
    queryCategory: 'resource_page',
    projectId: 'project-live-qualification',
    source: 'saved-fixture',
    provider: 'DataForSeoSearchProvider'
  },
  {
    id: 'live-opp-3',
    domain: 'reddit.com',
    url: 'https://www.reddit.com/r/SEO/',
    title: 'SEO discussion and recommendations',
    snippet: 'Community discussion about SEO strategies and tool recommendations.',
    query: 'SEO tools community',
    queryCategory: 'competitor_discovery',
    projectId: 'project-live-qualification',
    source: 'saved-fixture',
    provider: 'DataForSeoSearchProvider'
  },
  {
    id: 'live-opp-4',
    domain: 'casino-offers.example',
    url: 'https://casino-offers.example/best-casino-pills',
    title: 'Best casino deals and pills online',
    snippet: 'Spammy offers and discounted pills with casino promos.',
    query: 'SEO tools directory',
    queryCategory: 'directory',
    projectId: 'project-live-qualification',
    source: 'saved-fixture',
    provider: 'DataForSeoSearchProvider'
  }
];

async function main() {
  const prospectService = {
    listProspects: async () => [],
    createProspect: async (prospect) => ({ success: true, prospect })
  };
  const scoringService = new ProspectScoringService();
  const qualificationService = new QualificationService({ prospectService });

  const qualifiedEvaluation = await qualificationService.qualifyOpportunities(savedDiscoveryOpportunities, { projectId: 'project-live-qualification' });
  const savedProspects = qualifiedEvaluation.savedProspects;
  const scoredProspects = scoringService.scoreProspects(savedProspects.map((prospect) => ({
    domain: prospect.domain,
    websiteUrl: prospect.websiteUrl,
    category: prospect.category,
    source: prospect.source,
    priority: prospect.priority,
    notes: prospect.notes,
    status: prospect.status
  })));

  console.log(JSON.stringify({
    totalDiscoveryOpportunities: savedDiscoveryOpportunities.length,
    qualified: qualifiedEvaluation.summary.qualified,
    review: qualifiedEvaluation.summary.review,
    rejected: qualifiedEvaluation.summary.rejected,
    prospectsSaved: savedProspects.length,
    qualifiedProspects: savedProspects,
    topScoredProspects: scoredProspects.slice(0, 3).map(({ prospect, score }) => ({
      domain: prospect.domain,
      score: score.finalPriorityScore,
      category: prospect.category,
      priority: prospect.priority,
      notes: prospect.notes
    })),
    warnings: qualifiedEvaluation.warnings,
    errors: []
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
