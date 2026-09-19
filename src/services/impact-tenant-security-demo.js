import { createSeoImpactDemoRuntime, impactContext, otherImpactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

const runtime = await createSeoImpactDemoRuntime('impact-tenant-security-demo');
const seeded = await seedSeoImpact(runtime);
const checks = [];
try { await runtime.seoImpactService.getChange(seeded.change.id, otherImpactContext); checks.push(false); } catch { checks.push(true); }
try { await runtime.seoImpactService.evaluateImpact(seeded.change.id, otherImpactContext); checks.push(false); } catch { checks.push(true); }
try { await runtime.seoImpactService.recordChange({ changeType: 'title_change', affectedEntities: [{ entityType: 'project_page', entityId: seeded.page.id }] }, otherImpactContext); checks.push(false); } catch { checks.push(true); }
const otherList = await runtime.seoImpactService.listChanges(otherImpactContext);
const result = { crossTenantLeaks: otherList.length, crossProjectMappings: checks[2] ? 0 : 1, authorizationBypasses: checks.every(Boolean) ? 0 : 1, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.crossTenantLeaks || result.crossProjectMappings || result.authorizationBypasses) process.exitCode = 1;
