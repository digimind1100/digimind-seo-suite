import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { ProjectRepository } from '../data/project-repository.js';
import { ProspectRepository } from '../data/prospect-repository.js';
import { ProjectService } from '../services/project-service.js';
import { ProspectService } from '../services/prospect-service.js';
import { ProspectScoringService } from '../services/prospect-scoring-service.js';
import { SeoGoalsService } from '../services/seo-goals-service.js';
import { ReportingService } from '../services/reporting-service.js';
import { PlannerAgent } from '../agents/planner/index.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-vertical-slice-'));
  const projectRepository = new ProjectRepository({ filePath: path.join(tempDir, 'projects.csv') });
  const prospectRepository = new ProspectRepository({ filePath: path.join(tempDir, 'prospects.csv') });
  const projectService = new ProjectService({ repository: projectRepository });
  const prospectService = new ProspectService({ repository: prospectRepository });
  const scoringService = new ProspectScoringService();
  const goalsService = new SeoGoalsService();
  const reportingService = new ReportingService();
  const plannerAgent = new PlannerAgent({ goalsService });
  const discoveryEngine = new OpportunityDiscoveryEngine();

  let project = await projectService.findProjectByDomain('acme-ops.example');

  if (!project) {
    const created = await projectService.createProject({
      organizationName: 'Acme Operations',
      projectName: 'Acme SEO Vertical Slice',
      domain: 'acme-ops.example',
      websiteUrl: 'https://acme-ops.example',
      industry: 'SaaS',
      language: 'English',
      targetCountry: 'United States',
      competitors: ['hubspot.com'],
      goals: {
        targetMonthlyTraffic: 1400,
        targetMonthlyBacklinks: 10,
        targetAuthorityScore: 60,
        targetKeywords: ['workflow automation', 'seo operations'],
        targetCountry: 'United States',
        timeframeMonths: 4
      }
    });
    project = created.project;
  }

  const goalsSummary = {
    monthlyTargetSummary: goalsService.calculateMonthlyTargetSummary(project.goals).monthlyTargetSummary,
    status: goalsService.generateGoalStatus(project.goals).status
  };
  const plannerOutput = await plannerAgent.run({}, { project });
  const discoveryOutput = await discoveryEngine.plan({
    projectName: project.projectName,
    website: project.websiteUrl,
    niche: project.industry,
    targetCountry: project.targetCountry,
    keywords: project.goals?.targetKeywords || []
  });

  const sampleProspects = discoveryOutput.exampleGeneratedQueries.slice(0, 3).map((item, index) => ({
    domain: `prospect-${index + 1}.example`,
    websiteUrl: `https://prospect-${index + 1}.example`,
    category: index === 0 ? 'guest_post' : index === 1 ? 'business_directory' : 'community',
    source: 'vertical-slice',
    priority: index === 0 ? 'high' : 'medium',
    notes: item.exampleQuery
  }));

  const savedProspects = [];
  const warnings = [];

  for (const prospect of sampleProspects) {
    try {
      const created = await prospectService.createProspect(prospect);
      savedProspects.push(created.prospect);
    } catch (error) {
      warnings.push({ code: 'PROSPECT_SAVE_FAILED', message: error.message });
    }
  }

  const scoredProspects = scoringService.scoreProspects(savedProspects);
  const report = reportingService.generateReport({
    project,
    goalsSummary,
    prospects: savedProspects,
    scoredProspects,
    plannerOutput: { output: { result: plannerOutput } }
  });

  console.log(JSON.stringify({
    projectSummary: {
      projectName: project.projectName,
      domain: project.domain,
      industry: project.industry,
      targetCountry: project.targetCountry,
      status: project.status
    },
    seoGoalsSummary: goalsSummary,
    plannerOutput,
    discoverySummary: {
      categories: discoveryOutput.discoveryCategories.length,
      generatedQueries: discoveryOutput.exampleGeneratedQueries.length,
      topQuery: discoveryOutput.exampleGeneratedQueries[0]?.exampleQuery || null
    },
    savedProspectsCount: savedProspects.length,
    topScoredProspects: scoredProspects.slice(0, 3).map((entry) => ({
      domain: entry.prospect.domain,
      score: entry.score.finalPriorityScore,
      category: entry.prospect.category
    })),
    finalReportSummary: report.textSummary,
    warnings
  }, null, 2));

  await rm(tempDir, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
