import { createSeoDemoRuntime, mockSerpResults, seedSeoIntelligence, seoContext } from '../seo/seo-intelligence-demo-runtime.js';

const runtime = await createSeoDemoRuntime('seo-serp-demo');
const seeded = await seedSeoIntelligence(runtime.seoIntelligenceService);
const intelligence = await runtime.seoIntelligenceService.getKeywordIntelligence(seeded.keywordA.id, seoContext);
const result = {
  projectPositionDetected: intelligence.currentPosition === 2,
  trackedCompetitorDetected: intelligence.competitorsRanking.length === 1,
  normalizedResultsValid: intelligence.latestSerp.results.every((item) => item.domain && item.url && item.position),
  providerSpecificLeakage: JSON.stringify(intelligence.latestSerp).includes('tasks') ? 1 : 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.projectPositionDetected || !result.trackedCompetitorDetected || !result.normalizedResultsValid || result.providerSpecificLeakage) process.exitCode = 1;
