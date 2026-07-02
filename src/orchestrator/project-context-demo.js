import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SeoOrchestrator } from './index.js';
import { BacklinkAgent } from '../agents/backlink/index.js';
import { ProjectRepository } from '../data/project-repository.js';
import { ProjectService } from '../services/project-service.js';

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-project-context-'));
  const repository = new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') });
  const projectService = new ProjectService({ repository });
  const orchestrator = new SeoOrchestrator({ projectService });

  orchestrator.registerAgent(new BacklinkAgent());

  await projectService.createProject({
    organizationName: 'Northstar Labs',
    projectName: 'Example SaaS Project',
    domain: 'northstarlabs.com',
    websiteUrl: 'https://northstarlabs.com',
    industry: 'SaaS',
    language: 'English',
    targetCountry: 'United States',
    competitors: ['hubspot.com'],
    goals: ['Grow signups']
  });

  const loadedProject = await projectService.findProjectByDomain('northstarlabs.com');
  const result = await orchestrator.executeProjectAgent('BacklinkAgent', {
    projectDomain: 'northstarlabs.com',
    input: {
      keywords: ['analytics', 'saas reporting'],
      niche: 'analytics software'
    }
  });

  const errorExample = await orchestrator.executeProjectAgent('BacklinkAgent', {
    projectDomain: 'missing.example',
    input: {
      keywords: ['analytics']
    }
  });

  console.log(JSON.stringify({
    loadedProject,
    agentName: result.agent,
    agentOutput: result.output,
    errorExample
  }, null, 2));

  await rm(tempDir, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
