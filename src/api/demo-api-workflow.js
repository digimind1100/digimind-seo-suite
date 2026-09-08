import { createDemoApiFixture, DEMO_IDS } from './fixtures/demo-api-fixtures.js';
import { apiRequest, startTestServer } from './test-client.js';

const fixture = await createDemoApiFixture();
const server = await startTestServer(fixture.app);
const warnings = [];
const errors = [];

try {
  const response = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/workflows/run`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { workflowId: 'api-demo-workflow' }
  });
  const run = response.body?.data?.run;
  const persisted = run ? await fixture.services.orchestratorService.getRun(run.id) : null;
  const actor = persisted?.metadata?.actor || persisted?.metadata?.options?.context || {};
  const crossTenantRuns = (await fixture.services.orchestratorService.repository.list({ organizationId: DEMO_IDS.orgB, projectId: DEMO_IDS.projectA1 })).length;

  if (response.status < 200 || response.status >= 300) errors.push(`Expected HTTP 2xx, received ${response.status}.`);
  if (!run?.id || !persisted) errors.push('Expected run to be created.');
  if (actor.userId !== DEMO_IDS.userOwnerA) errors.push('Expected workflow actor to come from tenant context.');
  if (persisted?.organizationId !== DEMO_IDS.orgA || persisted?.projectId !== DEMO_IDS.projectA1) errors.push('Expected run to be scoped to the requested organization/project.');
  if (crossTenantRuns !== 0) errors.push('Expected no cross-tenant run data.');

  console.log(JSON.stringify({
    status: response.status,
    runId: run?.id || null,
    actor,
    organizationId: persisted?.organizationId || null,
    projectId: persisted?.projectId || null,
    crossTenantRuns,
    warnings,
    errors
  }, null, 2));

  process.exitCode = errors.length > 0 || warnings.length > 0 ? 1 : 0;
} finally {
  await server.close();
}
