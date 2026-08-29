import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { QualificationService } from './qualification-service.js';
import { ProspectScoringService } from './prospect-scoring-service.js';
import { ProspectTaskGenerationService } from './prospect-task-generation-service.js';
import { TaskService } from './task-service.js';
import { ApprovalService } from './approval-service.js';
import { TaskRepository } from '../data/task-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { BaseWorker } from '../workers/base-worker.js';

const savedDiscoveryOpportunities = [
  {
    id: 'opp-guest-post',
    domain: 'www.seotoolsguide.com',
    url: 'https://seotoolsguide.com/write-for-us',
    title: 'SEO tools write for us and guest post guidelines',
    snippet: 'A strong editorial site covering SEO tools, content strategies, and contributor opportunities.',
    query: 'SEO tools write for us',
    queryCategory: 'guest_post',
    projectId: 'project-qualification-flow',
    source: 'saved-fixture',
    provider: 'DataForSeoSearchProvider'
  },
  {
    id: 'opp-resource-page',
    domain: 'www.marketing-resource-hub.com',
    url: 'https://marketing-resource-hub.com/seo-resources',
    title: 'SEO resources for marketing teams',
    snippet: 'A curated resource page for SEO tools and digital marketing strategies.',
    query: 'SEO tools resources',
    queryCategory: 'resource_page',
    projectId: 'project-qualification-flow',
    source: 'saved-fixture',
    provider: 'DataForSeoSearchProvider'
  },
  {
    id: 'opp-review',
    domain: 'reddit.com',
    url: 'https://www.reddit.com/r/SEO/',
    title: 'SEO discussion and recommendations',
    snippet: 'Community discussion about SEO strategies and tool recommendations.',
    query: 'SEO tools community',
    queryCategory: 'competitor_discovery',
    projectId: 'project-qualification-flow',
    source: 'saved-fixture',
    provider: 'DataForSeoSearchProvider'
  },
  {
    id: 'opp-spam',
    domain: 'casino-offers.example',
    url: 'https://casino-offers.example/best-casino-pills',
    title: 'Best casino deals and pills online',
    snippet: 'Spammy offers and discounted pills with casino promos.',
    query: 'SEO tools directory',
    queryCategory: 'directory',
    projectId: 'project-qualification-flow',
    source: 'saved-fixture',
    provider: 'DataForSeoSearchProvider'
  }
];

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-qualification-to-tasks-demo-'));
  const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const approvalService = new ApprovalService({ repository: approvalRepository });
  const taskService = new TaskService({ repository: taskRepository, approvalService });
  const registry = new WorkerRegistry();
  registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
  registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));
  registry.register(new BaseWorker({ workerName: 'DirectoryWorker', supportedTaskCategories: ['directory_submission'] }));

  const qualificationService = new QualificationService({ prospectService: { listProspects: async () => [], createProspect: async (prospect) => ({ success: true, prospect }) } });
  const scoringService = new ProspectScoringService();
  const taskGenerationService = new ProspectTaskGenerationService({ taskService, approvalService, registry });

  const evaluations = [];
  for (const opportunity of savedDiscoveryOpportunities) {
    const result = await qualificationService.qualifyOpportunity(opportunity, { projectId: 'project-qualification-flow' });
    evaluations.push(result);
  }

  const qualifiedProspects = evaluations.filter((item) => item.decision === 'qualified').map((item) => ({
    id: item.id || `${item.domain}-${Date.now()}`,
    domain: item.domain,
    websiteUrl: item.url,
    category: item.queryCategory,
    source: item.provider || item.source,
    status: 'new',
    priority: item.queryPriority || 'medium',
    notes: item.title || item.snippet,
    description: item.snippet,
    qualificationScore: item.qualificationScore,
    decision: item.decision,
    projectId: item.projectId,
    score: item.qualificationScore
  }));

  const scoredProspects = scoringService.scoreProspects(qualifiedProspects).map(({ prospect, score }) => ({
    ...prospect,
    finalPriorityScore: score.finalPriorityScore,
    relevanceScore: score.relevanceScore,
    authorityPotentialScore: score.authorityPotentialScore,
    spamRiskScore: score.spamRiskScore
  }));

  const taskResult = await taskGenerationService.generateTasksFromProspects(scoredProspects, {
    projectId: 'project-qualification-flow',
    workflowId: 'workflow-qualification-to-task'
  });

  const approvalRequests = await approvalService.listApprovalRequests();
  const waitingApprovalTasks = await taskService.listTasks({ status: 'waiting_approval' });

  console.log(JSON.stringify({
    opportunityDecisions: evaluations.map((item) => ({
      id: item.id,
      domain: item.domain,
      decision: item.decision,
      score: item.qualificationScore,
      reason: item.decisionReason || item.reasons[item.reasons.length - 1]
    })),
    qualifiedProspects: scoredProspects,
    tasksGenerated: taskResult.generatedTasks,
    totalTasks: taskResult.totalTasks,
    skipped: taskResult.skipped,
    duplicates: taskResult.duplicates,
    approvalRequests: approvalRequests.requests,
    waitingApprovalTasks: waitingApprovalTasks.tasks,
    warnings: taskResult.warnings,
    errors: taskResult.errors
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
