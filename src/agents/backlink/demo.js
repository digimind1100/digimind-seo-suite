import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BacklinkAgent } from './index.js';
import { ProjectRepository } from '../../data/project-repository.js';
import { ProjectService } from '../../services/project-service.js';

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-backlink-demo-'));
  const repository = new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') });
  const projectService = new ProjectService({ repository });
  const agent = new BacklinkAgent();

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

  const savedProject = await projectService.findProjectByDomain('northstarlabs.com');
  const result = await agent.run(
    { keywords: ['analytics', 'saas reporting'], niche: 'analytics software' },
    { project: savedProject }
  );

  console.log(JSON.stringify(result, null, 2));

  await rm(tempDir, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
