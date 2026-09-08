import { ClerkAuthenticationProvider } from './auth/clerk-authentication-provider.js';
import { createApiApp } from './app.js';
import { createDemoApiFixture, DEMO_IDS } from './fixtures/demo-api-fixtures.js';
import { MockClerkVerifier } from './fixtures/mock-clerk-verifier.js';
import { apiRequest, startTestServer } from './test-client.js';

const fixture = await createDemoApiFixture();
const provider = new ClerkAuthenticationProvider({
  externalIdentityService: fixture.services.externalIdentityService,
  verifier: new MockClerkVerifier({
    identities: {
      ownerA: {
        externalUserId: DEMO_IDS.clerkOwnerA,
        metadata: { organizationId: DEMO_IDS.orgB, role: 'owner', permissions: ['run_workflow'] }
      }
    }
  })
});
const app = createApiApp({
  services: fixture.services,
  authenticationProvider: provider,
  storageProvider: { name: 'csv', isAvailable: () => true },
  enableRequestLogging: false
});
const server = await startTestServer(app);
const warnings = [];
const errors = [];
let crossTenantLeaks = 0;
let authorizationBypasses = 0;

try {
  const allowed = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}`, {
    headers: { authorization: 'Bearer ownerA' }
  });
  const blocked = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}`, {
    headers: { authorization: 'Bearer ownerA', 'x-role': 'owner', 'x-organization-id': DEMO_IDS.orgB }
  });
  const externalOrgClaimTrusted = blocked.status === 200;

  if (allowed.status !== 200) errors.push('Expected Clerk-mapped Org A user to access Org A project.');
  if (blocked.status !== 403) crossTenantLeaks += 1;
  if (externalOrgClaimTrusted) authorizationBypasses += 1;

  console.log(JSON.stringify({
    provider: provider.getProviderName(),
    allowedStatus: allowed.status,
    blockedStatus: blocked.status,
    crossTenantLeaks,
    authorizationBypasses,
    externalOrgClaimTrusted,
    warnings,
    errors
  }, null, 2));

  process.exitCode = errors.length > 0 || warnings.length > 0 || crossTenantLeaks > 0 || authorizationBypasses > 0 ? 1 : 0;
} finally {
  await server.close();
}
