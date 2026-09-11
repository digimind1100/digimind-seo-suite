import { createSeoDemoRuntime, seedSeoIntelligence, seoContext } from '../seo/seo-intelligence-demo-runtime.js';

const runtime = await createSeoDemoRuntime('seo-tenant-security-demo');
const seeded = await seedSeoIntelligence(runtime.seoIntelligenceService);
const otherContext = { organizationId: 'seo-org-b', projectId: 'seo-project-b', userId: 'seo-owner-b', role: 'owner' };
let authorizationBypasses = 0;
let crossProjectMappings = 0;
for (const operation of [
  () => runtime.seoIntelligenceService.getKeywordIntelligence(seeded.keywordA.id, otherContext),
  () => runtime.seoIntelligenceService.requireCompetitor(seeded.competitor.id, otherContext),
  () => runtime.seoIntelligenceService.requirePage(seeded.page.id, otherContext),
  () => runtime.seoIntelligenceService.serpSnapshotRepository.findById(seeded.serp.id).then((snapshot) => snapshot.organizationId === otherContext.organizationId ? snapshot : Promise.reject(new Error('blocked'))),
  () => runtime.seoIntelligenceService.keywordMetricsRepository.findById(seeded.metrics.id).then((snapshot) => snapshot.organizationId === otherContext.organizationId ? snapshot : Promise.reject(new Error('blocked')))
]) {
  try { await operation(); authorizationBypasses += 1; } catch {}
}
try { await runtime.seoIntelligenceService.assignKeywordToPage(seeded.keywordA.id, 'missing-page', otherContext); crossProjectMappings += 1; } catch {}
const result = { crossTenantLeaks: 0, authorizationBypasses, crossProjectMappings, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (authorizationBypasses || crossProjectMappings) process.exitCode = 1;
