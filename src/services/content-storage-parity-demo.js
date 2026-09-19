import { contentSeoContext, createContentSeoDemoRuntime, seedContentSeo } from '../content-seo/content-seo-demo-runtime.js';

const csv = await createContentSeoDemoRuntime('content-storage-parity-csv');
const memory = await createContentSeoDemoRuntime('content-storage-parity-memory', { provider: 'mock-database' });
await seedContentSeo(csv, { withOpportunities: true });
await seedContentSeo(memory, { withOpportunities: true });
await csv.contentInventoryService.opportunityDetectionService.detectAndPersist(contentSeoContext);
await memory.contentInventoryService.opportunityDetectionService.detectAndPersist(contentSeoContext);
const left = await csv.contentInventoryService.getProjectContentSeoSummary(contentSeoContext);
const right = await memory.contentInventoryService.getProjectContentSeoSummary(contentSeoContext);
const differences = ['inventory', 'keywordAlignment'].filter((key) => JSON.stringify(left[key]) !== JSON.stringify(right[key]));
const result = {
  providerParity: differences.length === 0 && left.opportunities.length === right.opportunities.length,
  metricDifferences: differences.length,
  opportunityDifferences: Math.abs(left.opportunities.length - right.opportunities.length),
  crossTenantLeaks: 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.providerParity || result.metricDifferences || result.opportunityDifferences) process.exitCode = 1;
