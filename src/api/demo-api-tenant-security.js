import { createDemoApiFixture, DEMO_IDS } from './fixtures/demo-api-fixtures.js';
import { apiRequest, startTestServer } from './test-client.js';

const fixture = await createDemoApiFixture();
const server = await startTestServer(fixture.app);
const warnings = [];
const errors = [];
let crossTenantLeaks = 0;
let authorizationBypasses = 0;

try {
  const ownerOrgA = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}`, { userId: DEMO_IDS.userOwnerA });
  const ownerToOrgB = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}`, { userId: DEMO_IDS.userOwnerA });
  const viewerRead = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}`, { userId: DEMO_IDS.userViewerB });
  const viewerWorkflow = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/workflows/run`, { method: 'POST', userId: DEMO_IDS.userViewerB, body: { workflowId: 'viewer-denied' } });
  const forged = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/workflows/run`, {
    method: 'POST',
    userId: DEMO_IDS.userViewerB,
    headers: { role: 'owner', permissions: 'run_workflow', organizationId: DEMO_IDS.orgA },
    body: { workflowId: 'forged-denied' }
  });

  if (ownerOrgA.status !== 200) errors.push('Expected Org A owner to access Org A project.');
  if (ownerToOrgB.status !== 403) crossTenantLeaks += 1;
  if (viewerRead.status !== 200) errors.push('Expected Org B viewer to read Org B project.');
  if (viewerWorkflow.status !== 403) authorizationBypasses += 1;
  if (forged.status !== 403) authorizationBypasses += 1;

  console.log(JSON.stringify({
    ownerOrgAStatus: ownerOrgA.status,
    ownerToOrgBStatus: ownerToOrgB.status,
    viewerReadStatus: viewerRead.status,
    viewerWorkflowStatus: viewerWorkflow.status,
    forgedWorkflowStatus: forged.status,
    crossTenantLeaks,
    authorizationBypasses,
    warnings,
    errors
  }, null, 2));

  process.exitCode = errors.length > 0 || warnings.length > 0 || crossTenantLeaks > 0 || authorizationBypasses > 0 ? 1 : 0;
} finally {
  await server.close();
}
