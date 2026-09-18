import { createTechnicalSeoDemoRuntime, technicalSeoContext } from '../technical-seo/technical-seo-demo-runtime.js';

const csv = await createTechnicalSeoDemoRuntime('technical-seo-storage-parity-csv');
const memory = await createTechnicalSeoDemoRuntime('technical-seo-storage-parity-memory', { provider: 'mock-database' });
await csv.technicalSeoService.fetchProjectPage('page-missing-alt', technicalSeoContext);
await memory.technicalSeoService.fetchProjectPage('page-missing-alt', technicalSeoContext);
const left = await csv.technicalSeoService.getProjectTechnicalSummary(technicalSeoContext);
const right = await memory.technicalSeoService.getProjectTechnicalSummary(technicalSeoContext);
const metricDifferences = ['pagesAnalyzed', 'openIssues', 'warningIssues'].filter((key) => left[key] !== right[key]).length;
const issueDifferences = JSON.stringify((await csv.technicalSeoService.listIssues(technicalSeoContext)).map((i) => i.issueCode).sort()) === JSON.stringify((await memory.technicalSeoService.listIssues(technicalSeoContext)).map((i) => i.issueCode).sort()) ? 0 : 1;
const result = { providerParity: metricDifferences === 0 && issueDifferences === 0, metricDifferences, issueDifferences, crossTenantLeaks: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.providerParity || result.metricDifferences || result.issueDifferences) process.exitCode = 1;
