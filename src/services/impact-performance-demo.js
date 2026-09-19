import { createSeoImpactDemoRuntime, impactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

const runtime = await createSeoImpactDemoRuntime('impact-performance-demo');
const seeded = await seedSeoImpact(runtime);
const evaluated = await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
const c = evaluated.observation.comparison.performance;
const invalid = JSON.stringify(evaluated.observation).match(/NaN|Infinity/g) || [];
const result = { baselineSelected: evaluated.baseline.selected, observationWindowValid: evaluated.observation.observationWindow.observationStart === '2026-09-11', observationCompleted: evaluated.observation.status === 'completed', performanceComparisonCorrect: c.clicks.absolute === 18 && c.impressions.absolute === 120, ctrCalculationCorrect: Number.isFinite(c.ctr.absolute), positionSemanticsCorrect: c.averagePosition.positionDelta < 0 && c.averagePosition.positionDirection === 'improved', temporalAssociationRecorded: evaluated.observation.temporalAssociation === 'present', causalAttribution: evaluated.observation.causalAttribution, causalClaimsGenerated: evaluated.observation.causalAttribution === 'not_established' ? 0 : 1, nanValues: invalid.filter((v) => v === 'NaN').length, infinityValues: invalid.filter((v) => v === 'Infinity').length, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.observationCompleted || result.causalClaimsGenerated || result.nanValues || result.infinityValues) process.exitCode = 1;
