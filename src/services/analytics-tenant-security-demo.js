import { analyticsContext, createAnalyticsDemoRuntime } from './analytics-demo-runtime.js';

const runtime = await createAnalyticsDemoRuntime('analytics-tenant-security-demo');
const allowed = await runtime.analyticsService.getOrganizationOverview(analyticsContext, {});
let blocked = false;
try {
  await runtime.analyticsService.getOrganizationOverview(analyticsContext, { organizationId: 'analytics-org-b' });
} catch {
  blocked = true;
}
const result = {
  crossTenantLeaks: allowed.prospectCount === 4 ? 0 : 1,
  authorizationBypasses: blocked ? 0 : 1,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (result.crossTenantLeaks || result.authorizationBypasses) process.exitCode = 1;
