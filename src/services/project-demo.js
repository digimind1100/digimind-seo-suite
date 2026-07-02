import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProjectService } from './project-service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataFilePath = path.join(__dirname, '../../data/projects.csv');

const service = new ProjectService();

const sampleProjects = [
  {
    organizationName: 'ResumeBuilder.pk',
    projectName: 'ResumeBuilder SEO Program',
    domain: 'ResumeBuilder.pk',
    websiteUrl: 'https://ResumeBuilder.pk',
    industry: 'Career Services',
    language: 'English',
    targetCountry: 'Pakistan',
    competitors: ['cvbuilder.com', 'novoresume.com'],
    goals: ['Increase organic traffic', 'Improve lead generation']
  },
  {
    organizationName: 'Northstar Labs',
    projectName: 'Example SaaS Project',
    domain: 'northstarlabs.com',
    websiteUrl: 'https://northstarlabs.com',
    industry: 'SaaS',
    language: 'English',
    targetCountry: 'United States',
    competitors: ['hubspot.com', 'pipedrive.com'],
    goals: ['Grow signups', 'Rank for product keywords']
  },
  {
    organizationName: 'Brightview Dental',
    projectName: 'Example Local Business',
    domain: 'brightviewdental.com',
    websiteUrl: 'https://brightviewdental.com',
    industry: 'Healthcare',
    language: 'English',
    targetCountry: 'United States',
    competitors: ['smilesdental.com'],
    goals: ['Improve local visibility', 'Increase appointments']
  }
];

async function main() {
  await rm(dataFilePath, { force: true });

  console.log('DigiMind SEO Suite Project Model Demo');
  console.log('====================================');
  console.log('Creating sample projects...');

  for (const project of sampleProjects) {
    try {
      const created = await service.createProject(project);
      console.log(`Created project: ${created.project.projectName} (${created.project.domain})`);
    } catch (error) {
      console.log(`Create failed: ${error.message}`);
    }
  }

  try {
    await service.createProject(sampleProjects[0]);
  } catch (error) {
    console.log(`Duplicate prevention: ${error.message}`);
  }

  const listResult = await service.listProjects();
  console.log('\nProject List');
  console.log('-----------');
  console.log(JSON.stringify(listResult, null, 2));

  const pausedResult = await service.updateProjectStatus('resumebuilder.pk', 'paused');
  console.log('\nUpdated Project Status');
  console.log('----------------------');
  console.log(JSON.stringify(pausedResult, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
