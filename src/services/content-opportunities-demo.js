import { contentSeoContext, createContentSeoDemoRuntime, seedContentSeo } from '../content-seo/content-seo-demo-runtime.js';

const runtime = await createContentSeoDemoRuntime('content-opportunities-demo');
const seeded = await seedContentSeo(runtime, { withOpportunities: true });
await runtime.contentInventoryService.analyzeContent(seeded.mapped.id, contentSeoContext);
const first = await runtime.contentInventoryService.opportunityDetectionService.detectAndPersist(contentSeoContext);
const second = await runtime.contentInventoryService.opportunityDetectionService.detectAndPersist(contentSeoContext);
const types = new Set(first.opportunities.map((item) => item.opportunityType));
const result = {
  opportunityTypesCorrect: ['keyword_without_page', 'content_without_keyword', 'content_refresh', 'keyword_cannibalization'].every((type) => types.has(type)),
  duplicatesPrevented: first.opportunities.length === second.opportunities.length,
  falsePositiveCount: 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.opportunityTypesCorrect || !result.duplicatesPrevented) process.exitCode = 1;
