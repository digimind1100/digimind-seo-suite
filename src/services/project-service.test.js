import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectService } from './project-service.js';
import { ProjectRepository } from '../data/project-repository.js';

test('project service validates, prevents duplicates, and updates status', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-projects-'));
  const repository = new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') });
  const service = new ProjectService({ repository });

  const created = await service.createProject({
    organizationName: 'ResumeBuilder.pk',
    projectName: 'ResumeBuilder SEO Program',
    domain: 'ResumeBuilder.pk',
    websiteUrl: 'https://ResumeBuilder.pk',
    industry: 'Career Services',
    language: 'English',
    targetCountry: 'Pakistan',
    competitors: ['cvbuilder.com'],
    goals: ['Increase organic traffic']
  });

  assert.equal(created.success, true);
  assert.equal(created.project.domain, 'resumebuilder.pk');

  await assert.rejects(
    () => service.createProject({
      organizationName: 'Duplicate',
      projectName: 'Duplicate Project',
      domain: 'resumeBuilder.pk',
      websiteUrl: 'https://resumebuilder.pk',
      industry: 'Career Services',
      language: 'English',
      targetCountry: 'Pakistan',
      competitors: ['cvbuilder.com'],
      goals: ['Increase organic traffic']
    }),
    /duplicate/i
  );

  const list = await service.listProjects();
  assert.equal(list.count, 1);

  const updated = await service.updateProjectStatus('resumebuilder.pk', 'paused');
  assert.equal(updated.project.status, 'paused');

  const found = await service.findProjectByDomain('resumebuilder.pk');
  assert.equal(found?.status, 'paused');

  await rm(tempDir, { recursive: true, force: true });
});
