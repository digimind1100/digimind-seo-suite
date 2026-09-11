import { createSeoDemoRuntime, seedSeoIntelligence, seoContext } from '../seo/seo-intelligence-demo-runtime.js';

const runtime = await createSeoDemoRuntime('seo-intelligence-demo');
await seedSeoIntelligence(runtime.seoIntelligenceService);
const context = await runtime.seoIntelligenceService.getProjectSeoContext(seoContext);
const intelligence = await runtime.seoIntelligenceService.getKeywordIntelligence('keyword-a', seoContext);
const result = {
  marketsCreated: context.markets.length,
  keywordsTracked: context.keywordSummary.tracked,
  competitorsTracked: context.competitors.length,
  pagesCreated: context.pages.length,
  serpSnapshots: context.serpSummary.snapshots,
  metricsSnapshots: context.serpSummary.keywordsWithMetrics,
  projectPositionDetected: intelligence.currentPosition === 2,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (result.marketsCreated !== 1 || result.keywordsTracked < 2 || result.competitorsTracked < 1 || result.pagesCreated < 1 || !result.projectPositionDetected) process.exitCode = 1;
