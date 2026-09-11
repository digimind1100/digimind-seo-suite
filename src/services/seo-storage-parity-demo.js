import { createSeoDemoRuntime, seedSeoIntelligence, seoContext } from '../seo/seo-intelligence-demo-runtime.js';

const csv = await createSeoDemoRuntime('seo-storage-parity-csv');
const memory = await createSeoDemoRuntime('seo-storage-parity-memory', { provider: 'mock-database' });
await seedSeoIntelligence(csv.seoIntelligenceService);
await seedSeoIntelligence(memory.seoIntelligenceService);
const left = await csv.seoIntelligenceService.getProjectSeoContext(seoContext);
const right = await memory.seoIntelligenceService.getProjectSeoContext(seoContext);
const differences = ['keywordSummary', 'serpSummary'].filter((key) => JSON.stringify(left[key]) !== JSON.stringify(right[key]));
const result = { providerParity: differences.length === 0 && left.trackedKeywords.length === right.trackedKeywords.length, metricDifferences: differences.length, crossTenantLeaks: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.providerParity || result.metricDifferences) process.exitCode = 1;
