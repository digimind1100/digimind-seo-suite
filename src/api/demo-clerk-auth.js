import { ClerkAuthenticationProvider } from './auth/clerk-authentication-provider.js';
import { createDemoApiFixture, DEMO_IDS } from './fixtures/demo-api-fixtures.js';
import { MockClerkVerifier } from './fixtures/mock-clerk-verifier.js';
import { apiRequest, startTestServer } from './test-client.js';

const fixture = await createDemoApiFixture();
const provider = new ClerkAuthenticationProvider({
  externalIdentityService: fixture.services.externalIdentityService,
  verifier: new MockClerkVerifier({
    identities: {
      valid: { externalUserId: DEMO_IDS.clerkOwnerA },
      unknown: { externalUserId: 'clerk-user-unknown' },
      disabled: { externalUserId: DEMO_IDS.clerkDisabled },
      viewer: { externalUserId: DEMO_IDS.clerkViewerB, metadata: { role: 'owner', organizationId: DEMO_IDS.orgA } }
    }
  })
});
const app = fixture.app = (await import('./app.js')).createApiApp({
  services: fixture.services,
  authenticationProvider: provider,
  storageProvider: { name: 'csv', isAvailable: () => true },
  enableRequestLogging: false
});
const server = await startTestServer(app);
const warnings = [];
const errors = [];

try {
  const valid = await apiRequest(server.baseUrl, '/api/v1/me', { headers: { authorization: 'Bearer valid' } });
  const unknown = await apiRequest(server.baseUrl, '/api/v1/me', { headers: { authorization: 'Bearer unknown' } });
  const forgedRole = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}`, {
    headers: { authorization: 'Bearer viewer', 'x-role': 'owner', role: 'owner' }
  });
  const disabled = await apiRequest(server.baseUrl, '/api/v1/me', { headers: { authorization: 'Bearer disabled' } });

  const viewerOrg = forgedRole.body?.data?.project ? (await fixture.services.tenantContextService.resolveContext({ userId: DEMO_IDS.userViewerB, organizationId: DEMO_IDS.orgB, projectId: DEMO_IDS.projectB1 })) : null;
  const roleHeaderTrusted = viewerOrg?.role === 'owner';

  if (valid.status !== 200) errors.push('Expected mapped Clerk identity to authenticate.');
  if (unknown.status !== 401 || unknown.body.error.message.includes('clerk-user-unknown')) errors.push('Expected unknown Clerk identity to be denied without leaking external ID.');
  if (forgedRole.status !== 200 || roleHeaderTrusted) errors.push('Expected fake role header to be ignored.');
  if (disabled.status !== 401) errors.push('Expected disabled DigiMind user to be denied.');

  console.log(JSON.stringify({
    provider: provider.getProviderName(),
    validStatus: valid.status,
    unknownStatus: unknown.status,
    forgedRoleStatus: forgedRole.status,
    disabledStatus: disabled.status,
    roleHeaderTrusted,
    warnings,
    errors
  }, null, 2));

  process.exitCode = errors.length > 0 || warnings.length > 0 ? 1 : 0;
} finally {
  await server.close();
}
