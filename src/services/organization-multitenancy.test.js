import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantFixture } from './tenant-demo-fixtures.js';

test('organizations, users, memberships, and ownership protections work', async () => {
  const fixture = await createTenantFixture();
  try {
    assert.equal((await fixture.organizationService.getOrganization(fixture.orgA.id)).slug, 'digimind-internal');
    await assert.rejects(() => fixture.organizationService.createOrganization({ id: 'org-c', name: 'Duplicate', slug: 'digimind-internal' }), /already exists/);
    await assert.rejects(() => fixture.userService.createUser({ id: 'user-duplicate', email: 'OWNER-A@EXAMPLE.TEST' }), /already exists/);
    await assert.rejects(() => fixture.membershipService.addMember({ id: 'membership-duplicate', organizationId: fixture.orgA.id, userId: fixture.ownerA.id, role: 'viewer' }), /already exists/);
    const second = await fixture.membershipService.addMember({ id: 'membership-owner-b', organizationId: fixture.orgB.id, userId: fixture.ownerA.id, role: 'viewer' });
    assert.equal(second.membership.role, 'viewer');
    await assert.rejects(() => fixture.membershipService.changeRole(fixture.ownerMembership.id, 'manager'), /last organization owner/);
    await assert.rejects(() => fixture.membershipService.removeMembership(fixture.ownerMembership.id), /last organization owner/);
  } finally { await fixture.cleanup(); }
});

test('tenant context verifies organization project ownership and preserves RBAC truth', async () => {
  const fixture = await createTenantFixture();
  try {
    const ownerContext = await fixture.tenantContextService.resolveContext({ userId: fixture.ownerA.id, organizationId: fixture.orgA.id, projectId: fixture.projectA.id });
    assert.equal(ownerContext.role, 'owner');
    assert.equal(fixture.accessControlService.hasPermission(ownerContext.role, 'run_workflow'), true);
    await assert.rejects(() => fixture.tenantContextService.resolveContext({ userId: fixture.ownerA.id, organizationId: fixture.orgA.id, projectId: fixture.projectB.id }), /does not belong/);
    const viewerContext = await fixture.tenantContextService.resolveContext({ userId: fixture.viewerB.id, organizationId: fixture.orgB.id, projectId: fixture.projectB.id });
    assert.equal(viewerContext.role, 'viewer');
    assert.equal(fixture.accessControlService.hasPermission(viewerContext.role, 'run_workflow'), false);
  } finally { await fixture.cleanup(); }
});

test('organization-aware project creation requires ownership while legacy creation remains compatible', async () => {
  const fixture = await createTenantFixture();
  try {
    await assert.rejects(() => fixture.projectService.createOrganizationProject({ id: 'missing-org-project', projectName: 'Missing Org' }), /required fields|organizationId/);
    const legacy = await fixture.projectService.createProject({ id: 'legacy-project', organizationName: 'Legacy', projectName: 'Legacy Project', domain: 'legacy.example', websiteUrl: 'https://legacy.example', industry: 'SEO', language: 'English', targetCountry: 'US' });
    assert.equal(legacy.success, true);
  } finally { await fixture.cleanup(); }
});
