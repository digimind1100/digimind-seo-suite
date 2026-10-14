import path from 'node:path';
import { StorageProvider } from './storage-provider.js';
import { ProjectRepository } from '../data/project-repository.js';
import { ProspectRepository } from '../data/prospect-repository.js';
import { TaskRepository } from '../data/task-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { ExecutionRepository } from '../data/execution-repository.js';
import { ExecutionAttemptRepository } from '../data/execution-attempt-repository.js';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { OrganizationRepository } from '../data/organization-repository.js';
import { UserRepository } from '../data/user-repository.js';
import { OrganizationMembershipRepository } from '../data/organization-membership-repository.js';
import { ExternalIdentityRepository } from '../data/external-identity-repository.js';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { JobRepository } from '../data/job-repository.js';
import { ProjectInternalLinkRepository, TechnicalCrawlRunRepository, TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import { ActionCandidateRepository, ActionConflictRepository, ActionDependencyRepository, ActionProgressionAssessmentRepository, ActionVerificationRepository, SeoDecisionRepository, VerificationPlanRepository } from '../data/seo-decision-orchestration-repositories.js';

export class CsvStorageProvider extends StorageProvider {
  constructor({ dataDirectory = path.resolve('data') } = {}) {
    super({ name: 'csv' });
    this.dataDirectory = dataDirectory;
    this.repositories = new Map();
    this.connected = true;
  }

  async connect() {
    this.connected = true;
    return this;
  }

  getRepository(name) {
    if (!this.repositories.has(name)) {
      const file = (suffix) => path.join(this.dataDirectory, suffix);
      const repositories = {
        projects: () => new ProjectRepository({ filePath: file('projects.csv') }),
        prospects: () => new ProspectRepository({ filePath: file('prospects.csv') }),
        tasks: () => new TaskRepository({ filePath: file('tasks.csv') }),
        approvals: () => new ApprovalRequestRepository({ filePath: file('approvals.csv') }),
        executions: () => new ExecutionRepository({ filePath: file('execution-records.csv') }),
        executionAttempts: () => new ExecutionAttemptRepository({ filePath: file('execution-attempts.csv') }),
        operationalRuns: () => new OperationalRunRepository({ filePath: file('operational-runs.csv') })
        ,organizations: () => new OrganizationRepository({ filePath: file('organizations.csv') })
        ,users: () => new UserRepository({ filePath: file('users.csv') })
        ,organizationMemberships: () => new OrganizationMembershipRepository({ filePath: file('organization-memberships.csv') })
        ,externalIdentities: () => new ExternalIdentityRepository({ filePath: file('external-identities.csv') })
        ,auditEvents: () => new AuditEventRepository({ filePath: file('audit-events.csv') })
        ,jobs: () => new JobRepository({ filePath: file('jobs.csv') })
        ,technicalPageSnapshots: () => new TechnicalPageSnapshotRepository({ filePath: file('technical-page-snapshots.csv') })
        ,technicalSeoIssues: () => new TechnicalSeoIssueRepository({ filePath: file('technical-seo-issues.csv') })
        ,technicalCrawlRuns: () => new TechnicalCrawlRunRepository({ filePath: file('technical-crawl-runs.csv') })
        ,projectInternalLinks: () => new ProjectInternalLinkRepository({ filePath: file('project-internal-links.csv') })
        ,seoDecisions: () => new SeoDecisionRepository({ filePath: file('seo-decisions.csv') })
        ,actionCandidates: () => new ActionCandidateRepository({ filePath: file('action-candidates.csv') })
        ,actionDependencies: () => new ActionDependencyRepository({ filePath: file('action-dependencies.csv') })
        ,actionConflicts: () => new ActionConflictRepository({ filePath: file('action-conflicts.csv') })
        ,actionVerificationPlans: () => new VerificationPlanRepository({ filePath: file('action-verification-plans.csv') })
        ,actionVerifications: () => new ActionVerificationRepository({ filePath: file('action-verifications.csv') })
        ,actionProgressionAssessments: () => new ActionProgressionAssessmentRepository({ filePath: file('action-progression-assessments.csv') })
      };
      if (!repositories[name]) throw new Error(`CSV repository not found: ${name}.`);
      this.repositories.set(name, repositories[name]());
    }
    return this.repositories.get(name);
  }

  getMetadata() {
    return { name: this.name, connected: this.connected, dataDirectory: this.dataDirectory };
  }
}
