import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { DomainEventRepository } from '../data/domain-event-repository.js';
import { ExecutionRepository } from '../data/execution-repository.js';
import { JobRepository } from '../data/job-repository.js';
import { NotificationPreferenceRepository } from '../data/notification-preference-repository.js';
import { NotificationRepository } from '../data/notification-repository.js';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { OrganizationMembershipRepository } from '../data/organization-membership-repository.js';
import { OrganizationRepository } from '../data/organization-repository.js';
import { ProjectRepository } from '../data/project-repository.js';
import { ProspectRepository } from '../data/prospect-repository.js';
import { ReportSnapshotRepository } from '../data/report-snapshot-repository.js';
import { TaskRepository } from '../data/task-repository.js';
import { UserRepository } from '../data/user-repository.js';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { NotificationDeliveryProcessor } from '../jobs/notification-delivery-processor.js';
import { InAppNotificationProvider } from '../notifications/in-app-notification-provider.js';
import { NotificationDeliveryProviderRegistry } from '../notifications/notification-delivery-provider-registry.js';
import { AnalyticsAggregationService } from './analytics-aggregation-service.js';
import { AuditService } from './audit-service.js';
import { DomainEventService } from './domain-event-service.js';
import { JobDispatchService } from './job-dispatch-service.js';
import { JobService } from './job-service.js';
import { NotificationService } from './notification-service.js';
import { RecipientResolutionService } from './recipient-resolution-service.js';
import { ReportingService } from './reporting-service.js';
import { FixedClock } from '../time/clock.js';

export const analyticsContext = { organizationId: 'analytics-org-a', projectId: 'analytics-project-a', userId: 'analytics-owner-a', role: 'owner' };

export async function createAnalyticsDemoRuntime(name, { repositories = null, seed = true } = {}) {
  const dir = path.join(os.tmpdir(), `digimind-${name}`);
  if (!repositories) {
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
  }
  const clock = new FixedClock('2026-09-10T12:00:00.000Z');
  const repos = repositories || csvRepositories(dir);
  const auditService = new AuditService({ repository: repos.auditEvents });
  const domainEventService = new DomainEventService({ repository: repos.domainEvents, clock });
  const jobService = new JobService({ repository: repos.jobs, auditService, domainEventService, clock });
  const analyticsService = new AnalyticsAggregationService({ repositories: repos, clock });
  const recipientResolutionService = new RecipientResolutionService({ membershipRepository: repos.memberships, projectRepository: repos.projects, userRepository: repos.users });
  const notificationService = new NotificationService({ repository: repos.notifications, preferenceRepository: repos.notificationPreferences, jobService, auditService, recipientResolutionService, clock });
  const providerRegistry = new NotificationDeliveryProviderRegistry({ providers: [new InAppNotificationProvider({ clock })] });
  const processorRegistry = new JobProcessorRegistry({ processors: [new NotificationDeliveryProcessor({ notificationService, providerRegistry })] });
  const dispatchService = new JobDispatchService({ jobService, processorRegistry });
  const reportingService = new ReportingService({ analyticsService, snapshotRepository: repos.reportSnapshots, domainEventService, clock });
  if (seed) await seedAnalyticsFixture(repos);
  return { dir, clock, repositories: repos, auditService, domainEventService, jobService, analyticsService, notificationService, dispatchService, reportingService };
}

export function csvRepositories(dir) {
  return {
    organizations: new OrganizationRepository({ filePath: path.join(dir, 'organizations.csv') }),
    users: new UserRepository({ filePath: path.join(dir, 'users.csv') }),
    memberships: new OrganizationMembershipRepository({ filePath: path.join(dir, 'memberships.csv') }),
    projects: new ProjectRepository({ filePath: path.join(dir, 'projects.csv') }),
    prospects: new ProspectRepository({ filePath: path.join(dir, 'prospects.csv') }),
    tasks: new TaskRepository({ filePath: path.join(dir, 'tasks.csv') }),
    approvals: new ApprovalRequestRepository({ filePath: path.join(dir, 'approvals.csv') }),
    executions: new ExecutionRepository({ filePath: path.join(dir, 'executions.csv') }),
    operationalRuns: new OperationalRunRepository({ filePath: path.join(dir, 'runs.csv') }),
    auditEvents: new AuditEventRepository({ filePath: path.join(dir, 'audit.csv') }),
    jobs: new JobRepository({ filePath: path.join(dir, 'jobs.csv') }),
    domainEvents: new DomainEventRepository({ filePath: path.join(dir, 'events.csv') }),
    notifications: new NotificationRepository({ filePath: path.join(dir, 'notifications.csv') }),
    notificationPreferences: new NotificationPreferenceRepository({ filePath: path.join(dir, 'preferences.csv') }),
    reportSnapshots: new ReportSnapshotRepository({ filePath: path.join(dir, 'snapshots.csv') })
  };
}

export async function seedAnalyticsFixture(repos) {
  const t = (day, hour = 10) => `2026-09-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00.000Z`;
  await repos.organizations.create({ id: 'analytics-org-a', name: 'Analytics Org A', slug: 'analytics-org-a', status: 'active' });
  await repos.organizations.create({ id: 'analytics-org-b', name: 'Analytics Org B', slug: 'analytics-org-b', status: 'active' });
  await repos.users.create({ id: 'analytics-owner-a', email: 'analytics-owner-a@example.local', status: 'active' });
  await repos.users.create({ id: 'analytics-owner-b', email: 'analytics-owner-b@example.local', status: 'active' });
  await repos.memberships.create({ id: 'analytics-member-a', organizationId: 'analytics-org-a', userId: 'analytics-owner-a', role: 'owner', status: 'active' });
  await repos.memberships.create({ id: 'analytics-member-b', organizationId: 'analytics-org-b', userId: 'analytics-owner-b', role: 'owner', status: 'active' });
  await repos.projects.createProject({ id: 'analytics-project-a', organizationId: 'analytics-org-a', domain: 'analytics-a.example', status: 'active' });
  await repos.projects.createProject({ id: 'analytics-project-b', organizationId: 'analytics-org-b', domain: 'analytics-b.example', status: 'active' });
  for (const [id, status, category, source] of [['p1', 'new', 'guest_post', 'discovery'], ['p2', 'qualified', 'directory', 'discovery'], ['p3', 'review', 'outreach', 'manual'], ['p4', 'rejected', 'guest_post', 'manual']]) {
    await repos.prospects.createProspect({ id, organizationId: 'analytics-org-a', projectId: 'analytics-project-a', domain: `${id}.example`, status, category, source, createdAt: t(8) });
  }
  await repos.prospects.createProspect({ id: 'p-b', organizationId: 'analytics-org-b', projectId: 'analytics-project-b', domain: 'pb.example', status: 'qualified', createdAt: t(8) });
  for (const [id, status, category, priority] of [['task-1', 'completed', 'guest_post', 'high'], ['task-2', 'waiting_approval', 'outreach', 'medium'], ['task-3', 'cancelled', 'reporting', 'low']]) {
    await repos.tasks.createTask({ id, organizationId: 'analytics-org-a', projectId: 'analytics-project-a', title: id, status, category, priority, createdAt: t(8), updatedAt: t(9) });
  }
  await repos.approvals.create({ id: 'approval-1', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', actionType: 'outreach_email', status: 'approved', payload: JSON.stringify({ taskId: 'task-2' }), createdAt: t(8), updatedAt: t(9) });
  await repos.approvals.create({ id: 'approval-2', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', actionType: 'report_export', status: 'pending', payload: JSON.stringify({ taskId: 'task-3' }), createdAt: '2026-09-06T10:00:00.000Z', updatedAt: '2026-09-06T10:00:00.000Z' });
  await repos.executions.create({ id: 'exec-1', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', taskId: 'task-1', taskCategory: 'guest_post', workerName: 'GuestPostWorker', executionStatus: 'executed', durationMs: 100, createdAt: t(9), updatedAt: t(9) });
  await repos.executions.create({ id: 'exec-2', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', taskId: 'task-2', taskCategory: 'outreach', executionStatus: 'blocked', durationMs: 0, createdAt: t(9), updatedAt: t(9) });
  await repos.operationalRuns.create({ id: 'run-1', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', workflowId: 'wf-1', runType: 'discovery_cycle', status: 'completed', durationMs: 200, createdAt: t(9), updatedAt: t(9) });
  await repos.operationalRuns.create({ id: 'run-2', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', workflowId: 'wf-2', runType: 'full_seo_cycle', status: 'failed', durationMs: 300, createdAt: t(9), updatedAt: t(9) });
  await repos.jobs.create({ id: 'job-1', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', jobType: 'task_execution', jobName: 'Task job', status: 'completed', priority: 'normal', attemptNumber: 1, createdAt: t(9), updatedAt: t(9) });
  await repos.jobs.create({ id: 'job-2', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', jobType: 'report_generation', jobName: 'Report job', status: 'failed', priority: 'high', attemptNumber: 2, createdAt: t(9), updatedAt: t(9) });
  await repos.notifications.create({ id: 'note-1', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', eventId: 'event-1', eventType: 'workflow_completed', notificationType: 'workflow_completed', recipientUserId: 'analytics-owner-a', channel: 'in_app', title: 'Workflow completed', message: 'Done', deliveryStatus: 'delivered', readStatus: 'unread', priority: 'normal', deduplicationKey: 'note-1', createdAt: t(9) });
  await repos.auditEvents.append({ id: 'audit-1', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', action: 'permission_denied', category: 'security', outcome: 'denied', createdAt: t(9), timestamp: t(9), targetType: 'project', targetId: 'analytics-project-a' });
}

export function hasInvalidNumbers(value) {
  if (typeof value === 'number') return Number.isNaN(value) || !Number.isFinite(value);
  if (Array.isArray(value)) return value.some(hasInvalidNumbers);
  if (value && typeof value === 'object') return Object.values(value).some(hasInvalidNumbers);
  return false;
}
