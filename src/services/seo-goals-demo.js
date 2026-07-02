import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ProjectRepository } from '../data/project-repository.js';
import { ProjectService } from './project-service.js';
import { SeoGoalsService } from './seo-goals-service.js';

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-seo-goals-'));
  const repository = new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') });
  const projectService = new ProjectService({ repository });
  const seoGoalsService = new SeoGoalsService();

  const project = await projectService.createProject({
    organizationName: 'Northstar Labs',
    projectName: 'Example SEO Goals Project',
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

  const normalizedGoals = project.project.goals;

  console.log(JSON.stringify({
    createdProject: project.project,
    normalizedGoals,
    monthlyTargetSummary: seoGoalsService.calculateMonthlyTargetSummary(normalizedGoals),
    weeklyBreakdown: seoGoalsService.calculateWeeklyTargetBreakdown(normalizedGoals),
    goalStatus: seoGoalsService.generateGoalStatus(normalizedGoals),
    invalidGoalsExample: (() => {
      try {
        seoGoalsService.normalizeGoals({
          targetMonthlyTraffic: 0,
          targetMonthlyBacklinks: 2,
          targetAuthorityScore: 60,
          targetKeywords: 'not-an-array',
          targetCountry: 'United States',
          timeframeMonths: 2
        });
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: {
            message: error.message
          }
        };
      }
    })()
  }, null, 2));

  await rm(tempDir, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
