import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SeoOrchestrator } from './index.js';
import { BacklinkAgent } from '../agents/backlink/index.js';
import { ProjectRepository } from '../data/project-repository.js';
import { ProjectService } from '../services/project-service.js';

test('orchestrator loads a saved project into agent context and reports missing projects cleanly', async () => {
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

  const result = await orchestrator.executeProjectAgent('BacklinkAgent', {
    projectDomain: 'northstarlabs.com',
    input: {
      keywords: ['analytics', 'saas reporting'],
      niche: 'analytics software'
    }
  });

  assert.equal(result.success, true);
  assert.equal(result.agent, 'BacklinkAgent');
  assert.equal(result.context.project.projectName, 'Example SaaS Project');
  assert.equal(result.context.project.domain, 'northstarlabs.com');

  const missing = await orchestrator.executeProjectAgent('BacklinkAgent', {
    projectDomain: 'missing.example',
    input: {
      keywords: ['analytics']
    }
  });

  assert.equal(missing.success, false);
  assert.equal(missing.error.code, 'PROJECT_NOT_FOUND');

  await rm(tempDir, { recursive: true, force: true });
});
