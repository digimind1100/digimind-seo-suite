import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ApprovalRequestRepository } from '../../data/approval-request-repository.js';
import { ExecutionRepository } from '../../data/execution-repository.js';
import { ExternalIdentityRepository } from '../../data/external-identity-repository.js';
import { OperationalRunRepository } from '../../data/operational-run-repository.js';
import { OrganizationMembershipRepository } from '../../data/organization-membership-repository.js';
import { OrganizationRepository } from '../../data/organization-repository.js';
import { ProjectRepository } from '../../data/project-repository.js';
import { ProspectRepository } from '../../data/prospect-repository.js';
import { TaskRepository } from '../../data/task-repository.js';
import { UserRepository } from '../../data/user-repository.js';
import { AuditEventRepository } from '../../data/audit-event-repository.js';
import { JobRepository } from '../../data/job-repository.js';
import { DomainEventRepository } from '../../data/domain-event-repository.js';
import { NotificationRepository } from '../../data/notification-repository.js';
import { NotificationPreferenceRepository } from '../../data/notification-preference-repository.js';
import { ReportSnapshotRepository } from '../../data/report-snapshot-repository.js';
import {
  KeywordMetricsRepository,
  ProjectPageRepository,
  SearchMarketRepository,
  SeoCompetitorRepository,
  SeoKeywordRepository,
  SerpSnapshotRepository
} from '../../data/seo-intelligence-repositories.js';
import { createApiServices } from '../service-factory.js';
import { createApiApp } from '../app.js';
import { DevelopmentAuthenticationProvider } from '../auth/development-authentication-provider.js';

export const DEMO_IDS = {
  orgA: 'org-a',
  orgB: 'org-b',
  userOwnerA: 'user-owner-a',
  userManagerA: 'user-manager-a',
  userViewerB: 'user-viewer-b',
  projectA1: 'project-a-1',
  projectB1: 'project-b-1',
  taskA1: 'task-a-1',
  taskB1: 'task-b-1',
  approvalA1: 'approval-a-1',
  approvalB1: 'approval-b-1',
  runA1: 'run-a-1',
  runB1: 'run-b-1',
  executionA1: 'execution-a-1',
  executionB1: 'execution-b-1',
  clerkOwnerA: 'clerk-user-owner-a',
  clerkViewerB: 'clerk-user-viewer-b',
  clerkDisabled: 'clerk-user-disabled'
};

export async function createDemoApiFixture({ directory = null } = {}) {
  const dataDirectory = directory || path.join(os.tmpdir(), `digimind-api-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
  await rm(dataDirectory, { recursive: true, force: true });
  await mkdir(dataDirectory, { recursive: true });

  const repositories = {
    organizationRepository: new OrganizationRepository({ filePath: path.join(dataDirectory, 'organizations.csv') }),
    membershipRepository: new OrganizationMembershipRepository({ filePath: path.join(dataDirectory, 'organization-memberships.csv') }),
    userRepository: new UserRepository({ filePath: path.join(dataDirectory, 'users.csv') }),
    projectRepository: new ProjectRepository({ filePath: path.join(dataDirectory, 'projects.csv') }),
    prospectRepository: new ProspectRepository({ filePath: path.join(dataDirectory, 'prospects.csv') }),
    taskRepository: new TaskRepository({ filePath: path.join(dataDirectory, 'tasks.csv') }),
    approvalRepository: new ApprovalRequestRepository({ filePath: path.join(dataDirectory, 'approval-requests.csv') }),
    operationalRunRepository: new OperationalRunRepository({ filePath: path.join(dataDirectory, 'operational-runs.csv') }),
    executionRepository: new ExecutionRepository({ filePath: path.join(dataDirectory, 'execution-records.csv') }),
    externalIdentityRepository: new ExternalIdentityRepository({ filePath: path.join(dataDirectory, 'external-identities.csv') }),
    auditEventRepository: new AuditEventRepository({ filePath: path.join(dataDirectory, 'audit-events.csv') }),
    jobRepository: new JobRepository({ filePath: path.join(dataDirectory, 'jobs.csv') }),
    domainEventRepository: new DomainEventRepository({ filePath: path.join(dataDirectory, 'domain-events.csv') }),
    notificationRepository: new NotificationRepository({ filePath: path.join(dataDirectory, 'notifications.csv') }),
    notificationPreferenceRepository: new NotificationPreferenceRepository({ filePath: path.join(dataDirectory, 'notification-preferences.csv') }),
    reportSnapshotRepository: new ReportSnapshotRepository({ filePath: path.join(dataDirectory, 'report-snapshots.csv') }),
    searchMarketRepository: new SearchMarketRepository({ filePath: path.join(dataDirectory, 'search-markets.csv') }),
    seoKeywordRepository: new SeoKeywordRepository({ filePath: path.join(dataDirectory, 'seo-keywords.csv') }),
    projectPageRepository: new ProjectPageRepository({ filePath: path.join(dataDirectory, 'project-pages.csv') }),
    seoCompetitorRepository: new SeoCompetitorRepository({ filePath: path.join(dataDirectory, 'seo-competitors.csv') }),
    serpSnapshotRepository: new SerpSnapshotRepository({ filePath: path.join(dataDirectory, 'serp-snapshots.csv') }),
    keywordMetricsRepository: new KeywordMetricsRepository({ filePath: path.join(dataDirectory, 'keyword-metrics.csv') })
  };

  const services = createApiServices({ repositories });
  await seedDemoData(services);
  const authenticationProvider = new DevelopmentAuthenticationProvider({ userService: services.userService });
  const app = createApiApp({
    services,
    authenticationProvider,
    storageProvider: { name: 'csv', isAvailable: () => true },
    enableRequestLogging: false
  });

  return { dataDirectory, repositories, services, authenticationProvider, app };
}

export async function seedDemoData(services) {
  const now = '2026-09-08T00:00:00.000Z';

  await services.userService.createUser({ id: DEMO_IDS.userOwnerA, email: 'owner-a@digimind.local', displayName: 'Owner A', status: 'active', createdAt: now, updatedAt: now });
  await services.userService.createUser({ id: DEMO_IDS.userManagerA, email: 'manager-a@digimind.local', displayName: 'Manager A', status: 'active', createdAt: now, updatedAt: now });
  await services.userService.createUser({ id: DEMO_IDS.userViewerB, email: 'viewer-b@digimind.local', displayName: 'Viewer B', status: 'active', createdAt: now, updatedAt: now });
  await services.userService.createUser({ id: 'user-disabled', email: 'disabled@digimind.local', displayName: 'Disabled User', status: 'disabled', createdAt: now, updatedAt: now });

  await services.externalIdentityService.linkIdentity({ id: 'identity-clerk-owner-a', userId: DEMO_IDS.userOwnerA, provider: 'clerk', providerUserId: DEMO_IDS.clerkOwnerA, createdAt: now, updatedAt: now });
  await services.externalIdentityService.linkIdentity({ id: 'identity-clerk-viewer-b', userId: DEMO_IDS.userViewerB, provider: 'clerk', providerUserId: DEMO_IDS.clerkViewerB, createdAt: now, updatedAt: now });
  await services.externalIdentityService.linkIdentity({ id: 'identity-clerk-disabled', userId: 'user-disabled', provider: 'clerk', providerUserId: DEMO_IDS.clerkDisabled, createdAt: now, updatedAt: now });

  await services.organizationService.createOrganization({ id: DEMO_IDS.orgA, name: 'DigiMind Org A', slug: 'org-a', status: 'active', plan: 'internal', createdAt: now, updatedAt: now });
  await services.organizationService.createOrganization({ id: DEMO_IDS.orgB, name: 'DigiMind Org B', slug: 'org-b', status: 'active', plan: 'internal', createdAt: now, updatedAt: now });

  await services.membershipService.addMember({ id: 'membership-owner-a', organizationId: DEMO_IDS.orgA, userId: DEMO_IDS.userOwnerA, role: 'owner', status: 'active', createdAt: now, updatedAt: now });
  await services.membershipService.addMember({ id: 'membership-manager-a', organizationId: DEMO_IDS.orgA, userId: DEMO_IDS.userManagerA, role: 'manager', status: 'active', createdAt: now, updatedAt: now });
  await services.membershipService.addMember({ id: 'membership-viewer-b', organizationId: DEMO_IDS.orgB, userId: DEMO_IDS.userViewerB, role: 'viewer', status: 'active', createdAt: now, updatedAt: now });

  await services.projectService.createOrganizationProject({ id: DEMO_IDS.projectA1, organizationId: DEMO_IDS.orgA, organizationName: 'DigiMind Org A', projectName: 'Org A Project', domain: 'orga.example', websiteUrl: 'https://orga.example', industry: 'software', language: 'en', targetCountry: 'US', status: 'active', createdAt: now, updatedAt: now });
  await services.projectService.createOrganizationProject({ id: DEMO_IDS.projectB1, organizationId: DEMO_IDS.orgB, organizationName: 'DigiMind Org B', projectName: 'Org B Project', domain: 'orgb.example', websiteUrl: 'https://orgb.example', industry: 'software', language: 'en', targetCountry: 'US', status: 'active', createdAt: now, updatedAt: now });

  await services.prospectService.createProspect({ id: 'prospect-a-1', organizationId: DEMO_IDS.orgA, projectId: DEMO_IDS.projectA1, domain: 'prospect-a.example', websiteUrl: 'https://prospect-a.example', status: 'new' });
  await services.prospectService.createProspect({ id: 'prospect-b-1', organizationId: DEMO_IDS.orgB, projectId: DEMO_IDS.projectB1, domain: 'prospect-b.example', websiteUrl: 'https://prospect-b.example', status: 'new' });

  await services.taskService.createTask({ id: DEMO_IDS.taskA1, organizationId: DEMO_IDS.orgA, projectId: DEMO_IDS.projectA1, workflowId: 'workflow-a', title: 'Org A task', description: 'Scoped task for Org A.', category: 'planning', priority: 'medium', assignedRole: 'manager', estimatedHours: 1, sourceAgent: 'fixture', createdAt: now, updatedAt: now });
  await services.taskService.createTask({ id: DEMO_IDS.taskB1, organizationId: DEMO_IDS.orgB, projectId: DEMO_IDS.projectB1, workflowId: 'workflow-b', title: 'Org B task', description: 'Scoped task for Org B.', category: 'planning', priority: 'medium', assignedRole: 'manager', estimatedHours: 1, sourceAgent: 'fixture', createdAt: now, updatedAt: now });

  await services.approvalService.createApprovalRequest({ id: DEMO_IDS.approvalA1, organizationId: DEMO_IDS.orgA, projectId: DEMO_IDS.projectA1, actionType: 'outreach_email', requestedByRole: 'manager', requiredPermission: 'approve_outreach', title: 'Approve Org A outreach', description: 'Fixture approval A.', payload: { taskId: DEMO_IDS.taskA1 }, status: 'pending', createdAt: now, updatedAt: now });
  await services.approvalService.createApprovalRequest({ id: DEMO_IDS.approvalB1, organizationId: DEMO_IDS.orgB, projectId: DEMO_IDS.projectB1, actionType: 'outreach_email', requestedByRole: 'manager', requiredPermission: 'approve_outreach', title: 'Approve Org B outreach', description: 'Fixture approval B.', payload: { taskId: DEMO_IDS.taskB1 }, status: 'pending', createdAt: now, updatedAt: now });

  await services.orchestratorService.repository.create({ id: DEMO_IDS.runA1, organizationId: DEMO_IDS.orgA, projectId: DEMO_IDS.projectA1, workflowId: 'workflow-a', runType: 'discovery_cycle', status: 'completed', createdAt: now, updatedAt: now });
  await services.orchestratorService.repository.create({ id: DEMO_IDS.runB1, organizationId: DEMO_IDS.orgB, projectId: DEMO_IDS.projectB1, workflowId: 'workflow-b', runType: 'discovery_cycle', status: 'completed', createdAt: now, updatedAt: now });

  await services.trackingService.repository.create({ id: DEMO_IDS.executionA1, organizationId: DEMO_IDS.orgA, projectId: DEMO_IDS.projectA1, taskId: DEMO_IDS.taskA1, workflowId: 'workflow-a', taskCategory: 'planning', executionStatus: 'executed', workerStatus: 'completed', resultSummary: 'fixture', createdAt: now, updatedAt: now });
  await services.trackingService.repository.create({ id: DEMO_IDS.executionB1, organizationId: DEMO_IDS.orgB, projectId: DEMO_IDS.projectB1, taskId: DEMO_IDS.taskB1, workflowId: 'workflow-b', taskCategory: 'planning', executionStatus: 'executed', workerStatus: 'completed', resultSummary: 'fixture', createdAt: now, updatedAt: now });
}
