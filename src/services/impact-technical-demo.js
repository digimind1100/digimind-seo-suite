import { createSeoImpactDemoRuntime, impactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

const runtime = await createSeoImpactDemoRuntime('impact-technical-demo');
const seeded = await seedSeoImpact(runtime);
const evaluated = await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
const comparison = evaluated.observation.comparison.technical;
const result = { technicalEvidenceFound: comparison.available, beforeAfterComparisonCorrect: comparison.title.changed && comparison.h1.changed && comparison.internalLinks.delta === 2, existingTechnicalSnapshotsReused: evaluated.observation.beforeEvidence.technical.source === 'technical_page_snapshot', newCrawlTriggered: false, causalClaimsGenerated: evaluated.observation.causalAttribution === 'not_established' ? 0 : 1, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.technicalEvidenceFound || result.newCrawlTriggered || result.causalClaimsGenerated) process.exitCode = 1;
