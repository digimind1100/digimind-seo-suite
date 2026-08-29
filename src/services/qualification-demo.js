import { QualificationService } from './qualification-service.js';

const sampleOpportunities = [
  {
    id: 'opp-guest-post',
    domain: 'www.seotoolsguide.com',
    url: 'https://seotoolsguide.com/write-for-us',
    title: 'SEO tools write for us and guest post guidelines',
    snippet: 'A high-quality editorial site covering SEO tools, content strategies, and contributor opportunities.',
    query: 'SEO tools write for us',
    queryCategory: 'guest_post',
    projectId: 'project-demo-1',
    source: 'DiscoveryQueryService',
    provider: 'MockSearchProvider'
  },
  {
    id: 'opp-resource',
    domain: 'www.marketing-resource-hub.com',
    url: 'https://marketing-resource-hub.com/seo-resources',
    title: 'SEO resources for marketing teams',
    snippet: 'A curated resource page for SEO tools and digital marketing strategies.',
    query: 'SEO tools resources',
    queryCategory: 'resource_page',
    projectId: 'project-demo-1',
    source: 'DiscoveryQueryService',
    provider: 'MockSearchProvider'
  },
  {
    id: 'opp-competitor',
    domain: 'www.competitoranalysis.io',
    url: 'https://competitoranalysis.io/semrush-vs-ahrefs',
    title: 'Semrush vs Ahrefs comparison for SEO teams',
    snippet: 'A comparison article reviewing tools and market alternatives.',
    query: 'SEO tools alternatives',
    queryCategory: 'competitor_discovery',
    projectId: 'project-demo-1',
    source: 'DiscoveryQueryService',
    provider: 'MockSearchProvider'
  },
  {
    id: 'opp-directory',
    domain: 'www.seo-directory.example',
    url: 'https://seo-directory.example/listing/marketing-tools',
    title: 'Marketing tools directory',
    snippet: 'A directory listing of tools and services for digital marketing professionals.',
    query: 'SEO tools directory',
    queryCategory: 'directory',
    projectId: 'project-demo-1',
    source: 'DiscoveryQueryService',
    provider: 'MockSearchProvider'
  },
  {
    id: 'opp-community',
    domain: 'reddit.com',
    url: 'https://www.reddit.com/r/SEO/',
    title: 'SEO discussion and recommendations',
    snippet: 'Community discussion about SEO strategies and tool recommendations.',
    query: 'SEO tools community',
    queryCategory: 'competitor_discovery',
    projectId: 'project-demo-1',
    source: 'DiscoveryQueryService',
    provider: 'MockSearchProvider'
  },
  {
    id: 'opp-duplicate',
    domain: 'www.seotoolsguide.com',
    url: 'https://seotoolsguide.com/write-for-us/',
    title: 'SEO tools write for us and guest post guidelines',
    snippet: 'A high-quality editorial site covering SEO tools, content strategies, and contributor opportunities.',
    query: 'SEO tools write for us',
    queryCategory: 'guest_post',
    projectId: 'project-demo-1',
    source: 'DiscoveryQueryService',
    provider: 'MockSearchProvider'
  },
  {
    id: 'opp-spam',
    domain: 'casino-offers.example',
    url: 'https://casino-offers.example/best-casino-pills',
    title: 'Best casino deals and pills online',
    snippet: 'Spammy offers and discounted pills with casino promos.',
    query: 'SEO tools directory',
    queryCategory: 'directory',
    projectId: 'project-demo-1',
    source: 'DiscoveryQueryService',
    provider: 'MockSearchProvider'
  },
  {
    id: 'opp-unrelated',
    domain: 'www.gardening-tips.example',
    url: 'https://gardening-tips.example/flowers',
    title: 'Garden care and flower planting tips',
    snippet: 'General gardening advice unrelated to SEO or marketing.',
    query: 'SEO tools directory',
    queryCategory: 'directory',
    projectId: 'project-demo-1',
    source: 'DiscoveryQueryService',
    provider: 'MockSearchProvider'
  }
];

async function main() {
  const service = new QualificationService({
    prospectService: {
      listProspects: async () => [],
      createProspect: async (prospect) => ({ success: true, prospect })
    }
  });

  const result = await service.qualifyOpportunities(sampleOpportunities, { projectId: 'project-demo-1' });

  console.log(JSON.stringify({
    totalOpportunities: result.summary.total,
    qualified: result.summary.qualified,
    review: result.summary.review,
    rejected: result.summary.rejected,
    duplicates: result.summary.duplicates,
    reasons: result.qualified.flatMap((entry) => entry.reasons).concat(result.review.flatMap((entry) => entry.reasons)).concat(result.rejected.flatMap((entry) => entry.reasons)),
    qualificationScores: [
      ...result.qualified.map((entry) => ({ domain: entry.domain, score: entry.qualificationScore, decision: entry.decision })),
      ...result.review.map((entry) => ({ domain: entry.domain, score: entry.qualificationScore, decision: entry.decision })),
      ...result.rejected.map((entry) => ({ domain: entry.domain, score: entry.qualificationScore, decision: entry.decision }))
    ],
    prospectsActuallySaved: result.savedProspects,
    warnings: result.warnings
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
