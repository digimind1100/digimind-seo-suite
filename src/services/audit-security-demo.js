import { createDemoApiFixture, DEMO_IDS } from '../api/fixtures/demo-api-fixtures.js';
import { apiRequest, startTestServer } from '../api/test-client.js';

async function main() {
  const fixture = await createDemoApiFixture();
  const server = await startTestServer(fixture.app);
  try {
    await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectB1}`, { userId: DEMO_IDS.userOwnerA });
    await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/workflows/run`, {
      method: 'POST',
      userId: DEMO_IDS.userViewerB,
      body: { workflowId: 'demo-denied-workflow' }
    });

    const orgA = await fixture.services.auditService.list({ organizationId: DEMO_IDS.orgA, limit: 100 });
    const orgB = await fixture.services.auditService.list({ organizationId: DEMO_IDS.orgB, limit: 100 });
    const securityEvents = [...orgA.events, ...orgB.events].filter((event) => event.category === 'security');
    const activity = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/activity`, { userId: DEMO_IDS.userViewerB });
    const crossTenantLeaks = activity.body.data.filter((event) => event.organizationId === DEMO_IDS.orgA).length;
    const authorizationBypasses = activity.body.data.some((event) => event.action === 'workflow_started') ? 1 : 0;

    const result = {
      crossTenantLeaks,
      authorizationBypasses,
      securityEvents: securityEvents.length,
      actions: securityEvents.map((event) => event.action),
      warnings: [],
      errors: crossTenantLeaks === 0 && authorizationBypasses === 0 && securityEvents.length >= 2 ? [] : ['Audit security demo validation failed.']
    };
    console.log(JSON.stringify(result, null, 2));
    if (result.errors.length > 0) process.exitCode = 1;
  } finally {
    await server.close();
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2));
  process.exitCode = 1;
});
