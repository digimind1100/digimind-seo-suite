import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { DomainEventRepository } from '../data/domain-event-repository.js';
import { JobRepository } from '../data/job-repository.js';
import { NotificationPreferenceRepository } from '../data/notification-preference-repository.js';
import { NotificationRepository } from '../data/notification-repository.js';
import { OrganizationMembershipRepository } from '../data/organization-membership-repository.js';
import { OrganizationRepository } from '../data/organization-repository.js';
import { ProjectRepository } from '../data/project-repository.js';
import { UserRepository } from '../data/user-repository.js';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { NotificationDeliveryProcessor } from '../jobs/notification-delivery-processor.js';
import { InAppNotificationProvider } from '../notifications/in-app-notification-provider.js';
import { NotificationDeliveryProviderRegistry } from '../notifications/notification-delivery-provider-registry.js';
import { AuditService } from './audit-service.js';
import { DomainEventService } from './domain-event-service.js';
import { JobDispatchService } from './job-dispatch-service.js';
import { JobService } from './job-service.js';
import { NotificationService } from './notification-service.js';
import { RecipientResolutionService } from './recipient-resolution-service.js';
import { FixedClock } from '../time/clock.js';

export const notificationDemoContext = { organizationId: 'demo-org', projectId: 'demo-project', userId: 'demo-actor', role: 'manager' };

export async function createNotificationsDemoRuntime(name, { policies, clockValue = '2026-09-10T10:00:00.000Z' } = {}) {
  const dir = path.join(os.tmpdir(), `digimind-${name}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const clock = new FixedClock(clockValue);
  const repositories = {
    audit: new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') }),
    events: new DomainEventRepository({ filePath: path.join(dir, 'domain-events.csv') }),
    jobs: new JobRepository({ filePath: path.join(dir, 'jobs.csv') }),
    notifications: new NotificationRepository({ filePath: path.join(dir, 'notifications.csv') }),
    preferences: new NotificationPreferenceRepository({ filePath: path.join(dir, 'notification-preferences.csv') }),
    memberships: new OrganizationMembershipRepository({ filePath: path.join(dir, 'organization-memberships.csv') }),
    organizations: new OrganizationRepository({ filePath: path.join(dir, 'organizations.csv') }),
    projects: new ProjectRepository({ filePath: path.join(dir, 'projects.csv') }),
    users: new UserRepository({ filePath: path.join(dir, 'users.csv') })
  };
  const auditService = new AuditService({ repository: repositories.audit });
  const domainEventService = new DomainEventService({ repository: repositories.events, clock });
  const jobService = new JobService({ repository: repositories.jobs, auditService, clock, domainEventService });
  const recipientResolutionService = new RecipientResolutionService({ membershipRepository: repositories.memberships, projectRepository: repositories.projects, userRepository: repositories.users });
  const notificationService = new NotificationService({ repository: repositories.notifications, preferenceRepository: repositories.preferences, jobService, auditService, recipientResolutionService, policies, clock });
  const providerRegistry = new NotificationDeliveryProviderRegistry({ providers: [new InAppNotificationProvider({ clock })] });
  const processorRegistry = new JobProcessorRegistry({ processors: [new NotificationDeliveryProcessor({ notificationService, providerRegistry })] });
  const dispatchService = new JobDispatchService({ jobService, processorRegistry });

  await seedNotificationDemo({ repositories });
  return { dir, clock, repositories, auditService, domainEventService, jobService, notificationService, providerRegistry, processorRegistry, dispatchService };
}

export async function seedNotificationDemo({ repositories }) {
  const now = '2026-09-10T00:00:00.000Z';
  await repositories.organizations.create({ id: 'demo-org', name: 'Demo Org', slug: 'demo-org', status: 'active', plan: 'internal', createdAt: now, updatedAt: now });
  await repositories.organizations.create({ id: 'other-org', name: 'Other Org', slug: 'other-org', status: 'active', plan: 'internal', createdAt: now, updatedAt: now });
  await repositories.users.create({ id: 'demo-owner', email: 'owner@demo.local', displayName: 'Owner', status: 'active', createdAt: now, updatedAt: now });
  await repositories.users.create({ id: 'demo-actor', email: 'actor@demo.local', displayName: 'Actor', status: 'active', createdAt: now, updatedAt: now });
  await repositories.users.create({ id: 'other-user', email: 'other@demo.local', displayName: 'Other', status: 'active', createdAt: now, updatedAt: now });
  await repositories.memberships.create({ id: 'member-owner', organizationId: 'demo-org', userId: 'demo-owner', role: 'owner', status: 'active', createdAt: now, updatedAt: now });
  await repositories.memberships.create({ id: 'member-actor', organizationId: 'demo-org', userId: 'demo-actor', role: 'manager', status: 'active', createdAt: now, updatedAt: now });
  await repositories.memberships.create({ id: 'member-other', organizationId: 'other-org', userId: 'other-user', role: 'owner', status: 'active', createdAt: now, updatedAt: now });
  await repositories.projects.createProject({ id: 'demo-project', organizationId: 'demo-org', organizationName: 'Demo Org', projectName: 'Demo Project', domain: 'demo.example', createdAt: now, updatedAt: now });
}

export async function publishApprovalRequested(runtime, id = 'event-approval-requested') {
  const published = await runtime.domainEventService.publish({
    id,
    organizationId: 'demo-org',
    projectId: 'demo-project',
    eventType: 'approval_requested',
    sourceType: 'approval',
    sourceId: 'approval-1',
    actorUserId: 'demo-actor',
    payload: { approvalId: 'approval-1' }
  });
  return published.event;
}
