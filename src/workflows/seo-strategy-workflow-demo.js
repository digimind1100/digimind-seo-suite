import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { ProjectRepository } from '../data/project-repository.js';
import { ProjectService } from '../services/project-service.js';
import { ProspectScoringService } from '../services/prospect-scoring-service.js';
import { ReportingService } from '../services/reporting-service.js';
import { PlannerAgent } from '../agents/planner/index.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';
import { WorkflowEngine } from './workflow-engine.js';

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-workflow-demo-'));
  const repository = new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') });
  const projectService = new ProjectService({ repository });
  const plannerAgent = new PlannerAgent();
  const discoveryEngine = new OpportunityDiscoveryEngine();
  const scoringService = new ProspectScoringService();
  const reportingService = new ReportingService();
  const workflowEngine = new WorkflowEngine({ name: 'SEO Strategy Workflow' });

  const existingProject = await projectService.findProjectByDomain('northstarlabs.com');
  let project = existingProject;

  if (!project) {
    const created = await projectService.createProject({
      organizationName: 'Northstar Labs',
      projectName: 'Northstar SEO Strategy',
      domain: 'northstarlabs.com',
      websiteUrl: 'https://northstarlabs.com',
      industry: 'SaaS',
      language: 'English',
      targetCountry: 'United States',
      competitors: ['hubspot.com'],
      goals: {
        targetMonthlyTraffic: 1200,
        targetMonthlyBacklinks: 8,
        targetAuthorityScore: 55,
        targetKeywords: ['seo audit', 'link building'],
        targetCountry: 'United States',
        timeframeMonths: 3
      }
    });
    project = created.project;
  }

  workflowEngine.defineWorkflow({
    name: 'SEO Strategy Workflow',
    steps: [
      workflowEngine.createStep({
        name: 'load_project',
        handler: async () => ({ project }),
        requires: ['project']
      }),
      workflowEngine.createStep({
        name: 'validate_goals',
        handler: async () => ({ goalsValid: Boolean(project?.goals) }),
        requires: ['project']
      }),
      workflowEngine.createStep({
        name: 'run_planner_agent',
        handler: async (input, context) => {
          const result = await plannerAgent.run({}, { project, ...context });
          return result;
        },
        requires: ['project']
      }),
      workflowEngine.createStep({
        name: 'run_discovery_engine',
        handler: async () => discoveryEngine.plan({
          projectName: project?.projectName,
          website: project?.websiteUrl,
          niche: project?.industry,
          targetCountry: project?.targetCountry,
          keywords: project?.goals?.targetKeywords || []
        }),
        requires: ['project']
      }),
      workflowEngine.createStep({
        name: 'score_prospects',
        handler: async () => scoringService.scoreProspects([
          { domain: 'example.com', category: 'guest post', priority: 'high', notes: 'good fit' },
          { domain: 'demo.com', category: 'business directory', priority: 'medium', notes: 'solid' }
        ]),
        requires: ['project']
      }),
      workflowEngine.createStep({
        name: 'generate_report',
        handler: async (input, context) => {
          const plannerOutput = context.steps.find((step) => step.name === 'run_planner_agent');
          const report = reportingService.generateReport({
            project,
            goalsSummary: {
              monthlyTargetSummary: {
                traffic: project?.goals?.targetMonthlyTraffic || 0,
                backlinks: project?.goals?.targetMonthlyBacklinks || 0,
                authority: project?.goals?.targetAuthorityScore || 0,
                timeframe: project?.goals?.timeframeMonths || 0
              },
              status: 'planned'
            },
            prospects: [
              { domain: 'example.com', status: 'new' },
              { domain: 'demo.com', status: 'new' }
            ],
            scoredProspects: [
              { prospect: { domain: 'example.com' }, score: { finalPriorityScore: 80 } },
              { prospect: { domain: 'demo.com' }, score: { finalPriorityScore: 60 } }
            ],
            plannerOutput: plannerOutput?.result || {}
          });

          return report;
        },
        requires: ['project']
      })
    ]
  });

  const result = await workflowEngine.runWorkflow({}, { project });

  console.log(JSON.stringify({
    workflowName: result.workflowName,
    completedSteps: result.completedSteps,
    skippedSteps: result.skippedSteps,
    warnings: result.warnings,
    finalReportSummary: result.finalReportSummary
  }, null, 2));

  await rm(tempDir, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
