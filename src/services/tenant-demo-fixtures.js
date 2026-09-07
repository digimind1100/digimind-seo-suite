import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { CsvStorageProvider } from '../storage/csv-storage-provider.js';
import { OrganizationService } from './organization-service.js';
import { UserService } from './user-service.js';
import { OrganizationMembershipService } from './organization-membership-service.js';
import { ProjectService } from './project-service.js';
import { AccessControlService } from './access-control-service.js';
import { TenantContextService } from './tenant-context-service.js';
import { TenantGuardService } from './tenant-guard-service.js';

export async function createTenantFixture() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-tenant-'));
  const provider = new CsvStorageProvider({ dataDirectory: tempDir });
  const organizationRepository = provider.getRepository('organizations');
  const userRepository = provider.getRepository('users');
  const membershipRepository = provider.getRepository('organizationMemberships');
  const projectRepository = provider.getRepository('projects');
  const organizationService = new OrganizationService({ repository: organizationRepository });
  const userService = new UserService({ repository: userRepository });
  const membershipService = new OrganizationMembershipService({ repository: membershipRepository, organizationRepository, userRepository });
  const projectService = new ProjectService({ repository: projectRepository });
  const accessControlService = new AccessControlService();
  const tenantContextService = new TenantContextService({ organizationRepository, membershipRepository, projectService, accessControlService });
  const tenantGuardService = new TenantGuardService({ tenantContextService, accessControlService });

  const orgA = (await organizationService.createOrganization({ id: 'org-a', name: 'DigiMind Internal', slug: 'digimind-internal', plan: 'internal' })).organization;
  const orgB = (await organizationService.createOrganization({ id: 'org-b', name: 'Example Agency', slug: 'example-agency', plan: 'agency' })).organization;
  const ownerA = (await userService.createUser({ id: 'user-owner-a', email: 'owner-a@example.test', displayName: 'Owner A' })).user;
  const managerA = (await userService.createUser({ id: 'user-manager-a', email: 'manager-a@example.test', displayName: 'Manager A' })).user;
  const viewerB = (await userService.createUser({ id: 'user-viewer-b', email: 'viewer-b@example.test', displayName: 'Viewer B' })).user;
  const ownerMembership = (await membershipService.addMember({ id: 'membership-owner-a', organizationId: orgA.id, userId: ownerA.id, role: 'owner' })).membership;
  await membershipService.addMember({ id: 'membership-manager-a', organizationId: orgA.id, userId: managerA.id, role: 'manager' });
  await membershipService.addMember({ id: 'membership-viewer-b', organizationId: orgB.id, userId: viewerB.id, role: 'viewer' });
  const projectA = (await projectService.createOrganizationProject({ id: 'project-a-1', organizationId: orgA.id, organizationName: orgA.name, projectName: 'Org A Project', domain: 'org-a.example', websiteUrl: 'https://org-a.example', industry: 'SEO', language: 'English', targetCountry: 'US' })).project;
  const projectB = (await projectService.createOrganizationProject({ id: 'project-b-1', organizationId: orgB.id, organizationName: orgB.name, projectName: 'Org B Project', domain: 'org-b.example', websiteUrl: 'https://org-b.example', industry: 'SEO', language: 'English', targetCountry: 'US' })).project;
  return { tempDir, provider, organizationService, userService, membershipService, projectService, accessControlService, tenantContextService, tenantGuardService, orgA, orgB, ownerA, managerA, viewerB, ownerMembership, projectA, projectB, async cleanup() { await rm(tempDir, { recursive: true, force: true }); } };
}
