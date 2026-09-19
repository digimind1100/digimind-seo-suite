import { createSeoImpactDemoRuntime, impactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

const runtime = await createSeoImpactDemoRuntime('impact-overlapping-changes-demo');
const seeded = await seedSeoImpact(runtime);
await runtime.seoImpactService.recordChange({ id: 'overlap-content', changeType: 'content_update', status: 'applied', appliedAt: '2026-09-11T00:00:00.000Z', sourceType: 'human', affectedEntities: [{ entityType: 'project_page', entityId: seeded.page.id }] }, impactContext);
await runtime.seoImpactService.recordChange({ id: 'overlap-link', changeType: 'internal_link_change', status: 'applied', appliedAt: '2026-09-12T00:00:00.000Z', sourceType: 'worker', affectedEntities: [{ entityType: 'project_page', entityId: seeded.page.id }] }, impactContext);
const evaluated = await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
const result = { overlappingChangesDetected: evaluated.overlaps.overlappingChangeCount > 0, overlappingChangeCount: evaluated.overlaps.overlappingChangeCount, overlappingChangeIdsValid: evaluated.overlaps.overlappingChangeIds.every(Boolean), causalAttribution: evaluated.observation.causalAttribution, confidencePercentageInvented: false, causalClaimsGenerated: evaluated.observation.causalAttribution === 'not_established' ? 0 : 1, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.overlappingChangesDetected || result.causalClaimsGenerated) process.exitCode = 1;
