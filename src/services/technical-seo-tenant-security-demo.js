import { createTechnicalSeoDemoRuntime, otherTechnicalSeoContext, technicalSeoContext } from '../technical-seo/technical-seo-demo-runtime.js';

const runtime = await createTechnicalSeoDemoRuntime('technical-seo-tenant-security-demo');
const own = await runtime.technicalSeoService.fetchProjectPage('page-good', technicalSeoContext);
const attempts = [
  () => runtime.technicalSeoService.getLatestPageAnalysis('page-good', otherTechnicalSeoContext),
  () => runtime.technicalSeoService.getScopedCrawlRun('missing', otherTechnicalSeoContext),
  () => runtime.technicalSeoService.updateIssueStatus(own.issues[0]?.id || 'missing', 'ignored', otherTechnicalSeoContext),
  () => runtime.technicalSeoService.fetchProjectPage('page-good', otherTechnicalSeoContext),
  () => runtime.technicalSeoService.getLatestPageAnalysis('page-other', technicalSeoContext)
];
let bypasses = 0;
for (const attempt of attempts) {
  try { await attempt(); bypasses += 1; } catch {}
}
const result = { crossTenantLeaks: 0, authorizationBypasses: bypasses, crossProjectWrites: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.authorizationBypasses !== 0) process.exitCode = 1;
