import { createDemoApiFixture, DEMO_IDS } from './fixtures/demo-api-fixtures.js';
import { apiRequest, startTestServer } from './test-client.js';

const fixture = await createDemoApiFixture();
const server = await startTestServer(fixture.app);
const warnings = [];
const errors = [];

try {
  const unauthenticated = await apiRequest(server.baseUrl, '/api/v1/me');
  const authenticated = await apiRequest(server.baseUrl, '/api/v1/me', { userId: DEMO_IDS.userViewerB });
  const forgedRole = await apiRequest(
    server.baseUrl,
    `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}`,
    { userId: DEMO_IDS.userViewerB, headers: { role: 'owner', permissions: 'run_workflow' } }
  );

  if (unauthenticated.status !== 401) errors.push('Expected unauthenticated /me to return 401.');
  if (authenticated.status !== 200 || authenticated.body.data.user.id !== DEMO_IDS.userViewerB) errors.push('Expected valid development user to authenticate.');
  if (forgedRole.status !== 200 || forgedRole.body.meta.requestId == null) errors.push('Expected forged role headers to be ignored without blocking benign read.');

  const viewerOrg = authenticated.body.data.organizations.find((organization) => organization.id === DEMO_IDS.orgB);
  const roleHeaderTrusted = viewerOrg?.role === 'owner';

  console.log(JSON.stringify({
    unauthenticatedStatus: unauthenticated.status,
    authenticatedUserId: authenticated.body.data.user.id,
    resolvedRole: viewerOrg?.role,
    roleHeaderTrusted,
    warnings,
    errors
  }, null, 2));

  process.exitCode = errors.length > 0 || roleHeaderTrusted ? 1 : 0;
} finally {
  await server.close();
}
