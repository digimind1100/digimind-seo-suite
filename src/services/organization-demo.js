import { createTenantFixture } from './tenant-demo-fixtures.js';

const fixture = await createTenantFixture();
try {
  const duplicateMembership = await fixture.membershipService.addMember({ id: 'membership-duplicate', organizationId: fixture.orgA.id, userId: fixture.ownerA.id, role: 'admin' }).then(() => false).catch(() => true);
  const secondOrgMembership = (await fixture.membershipService.addMember({ id: 'membership-owner-b', organizationId: fixture.orgB.id, userId: fixture.ownerA.id, role: 'viewer' })).membership;
  const lastOwnerBlocked = await fixture.membershipService.removeMembership(fixture.ownerMembership.id).then(() => false).catch(() => true);
  const members = await fixture.membershipService.listOrganizationMembers(fixture.orgA.id);
  const result = { organizations: [fixture.orgA.id, fixture.orgB.id], memberships: { orgA: members.length, userOwnerRoles: [fixture.ownerMembership.role, secondOrgMembership.role], duplicateMembership, lastOwnerBlocked }, warnings: [], errors: [] };
  console.log(JSON.stringify(result, null, 2));
  if (!duplicateMembership || !lastOwnerBlocked || result.memberships.userOwnerRoles[0] === result.memberships.userOwnerRoles[1]) process.exitCode = 1;
} finally { await fixture.cleanup(); }
