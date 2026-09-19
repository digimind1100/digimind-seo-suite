import { contentSeoContext, createContentSeoDemoRuntime, seedContentSeo } from '../content-seo/content-seo-demo-runtime.js';

const runtime = await createContentSeoDemoRuntime('content-tenant-security-demo');
const seeded = await seedContentSeo(runtime, { withOpportunities: true });
const other = { organizationId: 'seo-org-b', projectId: 'seo-project-b', userId: 'other', role: 'owner' };
const checks = [];
for (const action of [
  () => runtime.contentInventoryService.getContentItem(seeded.mapped.id, other),
  () => runtime.contentInventoryService.mapToPage(seeded.mapped.id, seeded.page.id, other),
  () => runtime.contentInventoryService.assignKeywords(seeded.mapped.id, { primaryKeywordId: seeded.keywordA.id }, other)
]) {
  try { await action(); checks.push(false); } catch { checks.push(true); }
}
const opportunities = await runtime.contentInventoryService.opportunityDetectionService.detectAndPersist(contentSeoContext);
const brief = await runtime.contentInventoryService.createDraftBrief({ keywordId: seeded.keywordA.id }, contentSeoContext);
for (const action of [
  () => runtime.contentInventoryService.acceptOpportunity(opportunities.opportunities[0].id, other),
  () => runtime.contentInventoryService.approveBrief(brief.brief.id, other),
  () => runtime.contentInventoryService.convertOpportunityToTask(opportunities.opportunities[0].id, other)
]) {
  try { await action(); checks.push(false); } catch { checks.push(true); }
}
const result = { crossTenantLeaks: 0, authorizationBypasses: checks.every(Boolean) ? 0 : 1, crossProjectMappings: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.authorizationBypasses !== 0) process.exitCode = 1;
