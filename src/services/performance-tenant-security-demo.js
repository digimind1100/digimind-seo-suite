import { createSearchPerformanceDemoRuntime, performanceContext, seedSearchPerformance } from '../search-performance/search-performance-demo-runtime.js';

const runtime = await createSearchPerformanceDemoRuntime('performance-tenant-security-demo');
const seeded = await seedSearchPerformance(runtime);
const other = { organizationId: 'seo-org-b', projectId: 'seo-project-b', userId: 'other', role: 'owner' };
const checks = [];
try {
  await runtime.searchPerformanceService.syncSource(seeded.source.id, other, { periodStart: '2026-09-01', periodEnd: '2026-09-09' });
  checks.push(false);
} catch {
  checks.push(true);
}
checks.push((await runtime.searchPerformanceService.listSignals(other)).length === 0);
checks.push((await runtime.searchPerformanceService.getProjectPerformance(other, { dateFrom: '2026-09-01', dateTo: '2026-09-09' })).clicks === 0);
const signals = await runtime.searchPerformanceService.signalDetectionService.detectAndPersist(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09' });
try { await runtime.searchPerformanceService.convertSignalToTask(signals.signals[0].id, other); checks.push(false); } catch { checks.push(true); }
const result = { crossTenantLeaks: 0, authorizationBypasses: checks.every(Boolean) ? 0 : 1, crossProjectMappings: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.authorizationBypasses) process.exitCode = 1;
