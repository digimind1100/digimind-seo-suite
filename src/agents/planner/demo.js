import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SeoOrchestrator } from '../../orchestrator/index.js';
import { ProjectRepository } from '../../data/project-repository.js';
import { ProjectService } from '../../services/project-service.js';
import { PlannerAgent } from './index.js';

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-planner-demo-'));
  const repository = new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') });
  const projectService = new ProjectService({ repository });
  const orchestrator = new SeoOrchestrator({ projectService });
  orchestrator.registerAgent(new PlannerAgent());

  await projectService.createProject({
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

  const withGoals = await orchestrator.executeProjectAgent('PlannerAgent', {
    projectDomain: 'northstarlabs.com',
    input: {}
  });

  const missingGoals = await orchestrator.executeProjectAgent('PlannerAgent', {
    projectDomain: 'example.org',
    input: {}
  });

  console.log(JSON.stringify({
    withGoals,
    missingGoals
  }, null, 2));

  await rm(tempDir, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
