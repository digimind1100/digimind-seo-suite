import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { ProjectRepository } from '../data/project-repository.js';
import { ProspectRepository } from '../data/prospect-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { ProjectService } from '../services/project-service.js';
import { ProspectService } from '../services/prospect-service.js';
import { ProspectScoringService } from '../services/prospect-scoring-service.js';
import { SeoGoalsService } from '../services/seo-goals-service.js';
import { ReportingService } from '../services/reporting-service.js';
import { ApprovalService } from '../services/approval-service.js';
import { AccessControlService } from '../services/access-control-service.js';
import { TaskService } from '../services/task-service.js';
import { TaskRepository } from '../data/task-repository.js';
import { PlannerAgent } from '../agents/planner/index.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { BaseWorker } from '../workers/base-worker.js';
import { DiscoveryWorker } from '../workers/discovery-worker.js';
import { ReportingWorker } from '../workers/reporting-worker.js';

function buildProjectInput() {
  return {
    organizationName: 'DigiMind Demo Organization',
    projectName: 'Generic SEO Operations Project',
    domain: 'vertical-slice.example',
    websiteUrl: 'https://vertical-slice.example',
    industry: 'SaaS operations',
    language: 'English',
    targetCountry: 'Global',
    competitors: [],
    goals: {
      targetMonthlyTraffic: 1000,
      targetMonthlyBacklinks: 8,
      targetAuthorityScore: 50,
      targetKeywords: ['seo operations', 'workflow automation'],
      targetCountry: 'Global',
      timeframeMonths: 3
    }
  };
}

function buildTasks(project, plannerResult, discoveryResult) {
  const query = discoveryResult.exampleGeneratedQueries[0]?.exampleQuery || 'discovery opportunity';
  const roadmapFocus = plannerResult.weeklyExecutionRoadmap[0]?.focus || 'Execute the SEO plan.';

  return [
    {
      projectId: project.id,
      workflowId: 'vertical-slice-v2',
      title: 'Review discovery opportunities',
      description: `${roadmapFocus} Query seed: ${query}`,
      category: 'discovery',
      priority: 'medium',
      assignedRole: 'editor',
      estimatedHours: 2,
      dueDate: '2026-09-01',
      dependencies: [],
      sourceAgent: 'discovery'
    },
    {
      projectId: project.id,
      workflowId: 'vertical-slice-v2',
      title: 'Generate SEO execution report',
      description: 'Summarize the current project strategy and opportunity results.',
      category: 'reporting',
      priority: 'medium',
      assignedRole: 'manager',
      estimatedHours: 1,
      dueDate: '2026-09-02',
      dependencies: [],
      sourceAgent: 'reporting'
    },
    {
      projectId: project.id,
      workflowId: 'vertical-slice-v2',
      title: 'Prepare outreach action',
      description: 'Prepare a human-reviewed outreach action from a discovered opportunity.',
      category: 'outreach',
      priority: 'high',
      assignedRole: 'manager',
      estimatedHours: 2,
      dueDate: '2026-09-03',
      dependencies: [],
      sourceAgent: 'outreach'
    },
    {
      projectId: project.id,
      workflowId: 'vertical-slice-v2',
      title: 'Prepare guest post action',
      description: 'Prepare a human-reviewed guest post action from a discovered opportunity.',
      category: 'guest_post',
      priority: 'high',
      assignedRole: 'manager',
      estimatedHours: 3,
      dueDate: '2026-09-04',
      dependencies: [],
      sourceAgent: 'outreach'
    }
  ];
}

function buildProspects(discoveryResult) {
  return discoveryResult.exampleGeneratedQueries.slice(0, 3).map((entry, index) => ({
    domain: `opportunity-${index + 1}.example`,
    websiteUrl: `https://opportunity-${index + 1}.example`,
    category: index === 0 ? 'guest_post' : index === 1 ? 'business_directory' : 'community',
    source: 'opportunity-discovery',
    priority: index === 0 ? 'high' : 'medium',
    notes: entry.exampleQuery
  }));
}

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-vertical-slice-v2-'));
  const warnings = [];
  const errors = [];

  try {
    const goalsService = new SeoGoalsService();
    const projectService = new ProjectService({
      repository: new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') }),
      seoGoalsService: goalsService
    });
    const prospectService = new ProspectService({ repository: new ProspectRepository({ filePath: path.join(tempDir, 'prospects.csv') }) });
    const approvalService = new ApprovalService({
      repository: new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') }),
      accessControlService: new AccessControlService()
    });
    const taskService = new TaskService({
      repository: new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') }),
      approvalService
    });
    const plannerAgent = new PlannerAgent({ goalsService });
    const discoveryEngine = new OpportunityDiscoveryEngine();
    const scoringService = new ProspectScoringService();
    const reportingService = new ReportingService();
    const registry = new WorkerRegistry();

    registry.register(new DiscoveryWorker());
    registry.register(new ReportingWorker());
    registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
    registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));

    const projectInput = buildProjectInput();
    let project = await projectService.findProjectByDomain(projectInput.domain);
    if (!project) {
      project = (await projectService.createProject(projectInput)).project;
    }

    goalsService.validateGoals(project.goals);
    const goals = goalsService.normalizeGoals(project.goals);
    const plannerResult = (await plannerAgent.run({}, { project })).result;
    const discoveryResult = await discoveryEngine.plan({
      projectName: project.projectName,
      website: project.websiteUrl,
      niche: project.industry,
      targetCountry: project.targetCountry,
      keywords: goals.targetKeywords
    });

    const generatedTasks = await taskService.createTasks(buildTasks(project, plannerResult, discoveryResult));
    const initialDispatches = [];
    for (const task of generatedTasks.tasks) {
      initialDispatches.push(await taskService.dispatchTask(task, registry, { runId: 'vertical-slice-v2' }));
    }

    const outreachPending = initialDispatches.find((result) => result.task.category === 'outreach');
    const guestPostPending = initialDispatches.find((result) => result.task.category === 'guest_post');
    const outreachApproval = await approvalService.approveRequest(outreachPending.approvalRequest.id, { role: 'owner', decisionNote: 'Approved for deterministic demo execution.' });
    const guestPostApproval = await approvalService.rejectRequest(guestPostPending.approvalRequest.id, { role: 'owner', decisionNote: 'Rejected for deterministic demo execution.' });
    const approvedExecution = await taskService.dispatchTask(outreachPending.task, registry, { runId: 'vertical-slice-v2-approved' });
    const rejectedExecution = await taskService.dispatchTask(guestPostPending.task, registry, { runId: 'vertical-slice-v2-rejected' });

    const savedProspects = [];
    for (const prospect of buildProspects(discoveryResult)) {
      try {
        savedProspects.push((await prospectService.createProspect(prospect)).prospect);
      } catch (error) {
        warnings.push({ code: 'PROSPECT_SAVE_FAILED', message: error.message });
      }
    }

    const scoredProspects = scoringService.scoreProspects(savedProspects);
    const goalsSummary = {
      monthlyTargetSummary: goalsService.calculateMonthlyTargetSummary(goals).monthlyTargetSummary,
      status: goalsService.generateGoalStatus(goals).status
    };
    const report = reportingService.generateReport({
      project,
      goalsSummary,
      prospects: savedProspects,
      scoredProspects,
      plannerOutput: { output: { result: plannerResult } }
    });
    const taskList = await taskService.listTasks();
    const approvalList = await approvalService.listApprovalRequests();
    const workerResults = initialDispatches.concat(approvedExecution).filter((result) => result.worker).map((result) => result.result);

    console.log(JSON.stringify({
      project,
      goals,
      plannerResult,
      discoveryResult,
      generatedTasks: generatedTasks.tasks,
      executedTasks: taskList.tasks.filter((task) => task.status === 'completed'),
      tasksWaitingApproval: taskList.tasks.filter((task) => task.status === 'waiting_approval'),
      approvalRequests: approvalList.requests,
      workerResults,
      savedProspects,
      topScoredProspects: scoredProspects.slice(0, 3),
      finalReport: report,
      warnings: rejectedExecution.blocked ? warnings.concat({ code: 'REJECTED_TASK_BLOCKED', message: rejectedExecution.result.message }) : warnings,
      errors
    }, null, 2));
  } catch (error) {
    errors.push({ code: 'VERTICAL_SLICE_FAILED', message: error.message });
    console.log(JSON.stringify({ warnings, errors }, null, 2));
    process.exitCode = 1;
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

main();
