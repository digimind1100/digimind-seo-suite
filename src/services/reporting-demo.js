import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ProjectRepository } from '../data/project-repository.js';
import { ProjectService } from './project-service.js';
import { ProspectScoringService } from './prospect-scoring-service.js';
import { ReportingService } from './reporting-service.js';
import { PlannerAgent } from '../agents/planner/index.js';
import { SeoOrchestrator } from '../orchestrator/index.js';

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-reporting-demo-'));
  const repository = new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') });
  const projectService = new ProjectService({ repository });
  const scoringService = new ProspectScoringService();
  const reportingService = new ReportingService();
  const orchestrator = new SeoOrchestrator({ projectService });
  orchestrator.registerAgent(new PlannerAgent());

  const project = await projectService.createProject({
    organizationName: 'Northstar Labs',
    projectName: 'Example SaaS Project',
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

  const prospects = [
    { domain: 'example.com', category: 'guest post', priority: 'high', notes: 'Great fit' },
    { domain: 'demo.com', category: 'community', priority: 'medium', notes: 'Good fit' }
  ];

  const scoredProspects = prospects.map((prospect) => ({ prospect, score: scoringService.scoreProspect(prospect) }));
  const plannerOutput = await orchestrator.executeProjectAgent('PlannerAgent', {
    projectDomain: 'northstarlabs.com',
    input: {}
  });

  const report = reportingService.generateReport({
    project: project.project,
    goalsSummary: {
      monthlyTargetSummary: {
        traffic: 1200,
        backlinks: 8,
        authority: 55,
        timeframe: 3
      },
      status: 'planned'
    },
    prospects,
    scoredProspects,
    plannerOutput
  });

  console.log(JSON.stringify(report, null, 2));

  await rm(tempDir, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});