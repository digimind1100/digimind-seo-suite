import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectRepository } from './project-repository.js';

test('project repository preserves structured goals through CSV storage', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-project-repo-'));
  const repository = new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') });

  const created = await repository.createProject({
    organizationName: 'Northstar Labs',
    projectName: 'Example Project',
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

  assert.equal(typeof created.goals, 'object');
  assert.equal(created.goals.targetCountry, 'United States');
  assert.deepEqual(created.goals.targetKeywords, ['seo audit', 'link building']);

  await rm(tempDir, { recursive: true, force: true });
});
