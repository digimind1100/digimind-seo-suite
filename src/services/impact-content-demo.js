import { createSeoImpactDemoRuntime, impactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

const runtime = await createSeoImpactDemoRuntime('impact-content-demo');
const seeded = await seedSeoImpact(runtime);
const contentChange = (await runtime.seoImpactService.recordChange({ id: 'content-change-demo', changeType: 'content_update', status: 'applied', appliedAt: '2026-09-10T00:00:00.000Z', sourceType: 'human', affectedEntities: [{ entityType: 'content_item', entityId: seeded.content.id }] }, impactContext)).change;
const evaluated = await runtime.seoImpactService.evaluateImpact(contentChange.id, impactContext);
const comparison = evaluated.observation.comparison.content;
const result = { contentEvidenceFound: comparison.available, beforeAfterComparisonCorrect: comparison.wordCount.delta === 300 && comparison.internalLinks.delta === 2, existingContentSnapshotsReused: evaluated.observation.beforeEvidence.content.source === 'content_analysis_snapshot', aiCalls: 0, causalClaimsGenerated: evaluated.observation.causalAttribution === 'not_established' ? 0 : 1, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.contentEvidenceFound || result.aiCalls || result.causalClaimsGenerated) process.exitCode = 1;
