import assert from 'node:assert/strict';
import test from 'node:test';
import { ClerkAuthenticationProvider } from './auth/clerk-authentication-provider.js';
import { createAuthenticationProvider } from './auth/authentication-provider-factory.js';
import { DevelopmentAuthenticationProvider } from './auth/development-authentication-provider.js';
import { createDemoApiFixture, DEMO_IDS } from './fixtures/demo-api-fixtures.js';
import { MockClerkVerifier } from './fixtures/mock-clerk-verifier.js';
import { apiRequest, startTestServer } from './test-client.js';
import { createApiApp } from './app.js';

function clerkProvider(fixture, identities) {
  return new ClerkAuthenticationProvider({
    externalIdentityService: fixture.services.externalIdentityService,
    verifier: new MockClerkVerifier({ identities })
  });
}

test('ClerkAuthenticationProvider normalizes mapped identity to DigiMind user id only', async () => {
  const fixture = await createDemoApiFixture();
  const provider = clerkProvider(fixture, {
    valid: { externalUserId: DEMO_IDS.clerkOwnerA, metadata: { role: 'owner', organizationId: DEMO_IDS.orgB, sessionId: 'sess_safe' } }
  });

  const result = await provider.authenticate({
    method: 'GET',
    url: '/api/v1/me',
    headers: { authorization: 'Bearer valid' }
  });

  assert.equal(result.authenticated, true);
  assert.equal(result.provider, 'clerk');
  assert.equal(result.userId, DEMO_IDS.userOwnerA);
  assert.equal(result.externalUserId, DEMO_IDS.clerkOwnerA);
  assert.equal(result.metadata.sessionId, 'sess_safe');
  assert.equal(result.metadata.role, undefined);
  assert.equal(result.metadata.organizationId, undefined);
});

test('ClerkAuthenticationProvider rejects unknown mappings, missing tokens, invalid tokens, and disabled DigiMind users', async () => {
  const fixture = await createDemoApiFixture();
  const provider = clerkProvider(fixture, {
    unknown: { externalUserId: 'clerk-unknown' },
    disabled: { externalUserId: DEMO_IDS.clerkDisabled }
  });

  const missing = await provider.authenticate({ method: 'GET', url: '/', headers: {} });
  const invalid = await provider.authenticate({ method: 'GET', url: '/', headers: { authorization: 'Bearer invalid' } });
  const unknown = await provider.authenticate({ method: 'GET', url: '/', headers: { authorization: 'Bearer unknown' } });
  const disabled = await provider.authenticate({ method: 'GET', url: '/', headers: { authorization: 'Bearer disabled' } });

  assert.equal(missing.authenticated, false);
  assert.equal(invalid.authenticated, false);
  assert.equal(unknown.reason, 'mapping_required');
  assert.equal(disabled.reason, 'digimind_user_disabled');
});

test('ExternalIdentityService prevents duplicates and allows one DigiMind user to link multiple providers', async () => {
  const fixture = await createDemoApiFixture();
  await assert.rejects(
    () => fixture.services.externalIdentityService.linkIdentity({ id: 'duplicate', userId: DEMO_IDS.userOwnerA, provider: 'clerk', providerUserId: DEMO_IDS.clerkOwnerA }),
    /already exists/
  );

  await fixture.services.externalIdentityService.linkIdentity({ id: 'identity-auth0-owner-a', userId: DEMO_IDS.userOwnerA, provider: 'auth0', providerUserId: 'auth0-owner-a' });
  const identities = await fixture.services.externalIdentityService.listUserIdentities(DEMO_IDS.userOwnerA);

  assert.deepEqual(identities.map((identity) => identity.provider).sort(), ['auth0', 'clerk']);
});

test('Clerk org and role claims do not bypass DigiMind tenant membership', async (t) => {
  const fixture = await createDemoApiFixture();
  const provider = clerkProvider(fixture, {
    ownerA: { externalUserId: DEMO_IDS.clerkOwnerA, metadata: { organizationId: DEMO_IDS.orgB, role: 'owner', permissions: ['run_workflow'] } }
  });
  const app = createApiApp({
    services: fixture.services,
    authenticationProvider: provider,
    storageProvider: { name: 'csv', isAvailable: () => true },
    enableRequestLogging: false
  });
  const server = await startTestServer(app);
  t.after(async () => server.close());

  const allowed = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}`, {
    headers: { authorization: 'Bearer ownerA' }
  });
  const blocked = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}`, {
    headers: { authorization: 'Bearer ownerA', 'x-role': 'owner', 'x-organization-id': DEMO_IDS.orgB }
  });

  assert.equal(allowed.status, 200);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'ORGANIZATION_ACCESS_DENIED');
});

test('provider factory switches auth adapters without domain changes', async () => {
  const fixture = await createDemoApiFixture();
  const development = createAuthenticationProvider({ services: fixture.services, environment: { DIGIMIND_AUTH_PROVIDER: 'development' } });
  const clerk = createAuthenticationProvider({ services: fixture.services, environment: { DIGIMIND_AUTH_PROVIDER: 'clerk', CLERK_SECRET_KEY: 'sk_test_fake', CLERK_PUBLISHABLE_KEY: 'pk_test_fake' } });

  assert.ok(development instanceof DevelopmentAuthenticationProvider);
  assert.ok(clerk instanceof ClerkAuthenticationProvider);
});
