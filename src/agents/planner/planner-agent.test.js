import test from 'node:test';
import assert from 'node:assert/strict';
import { PlannerAgent } from './index.js';
import { SeoGoalsService } from '../../services/seo-goals-service.js';

test('planner agent builds a strategy from project context and SEO goals', async () => {
  const agent = new PlannerAgent();
  const goalsService = new SeoGoalsService();

  const result = await agent.run({}, {
    project: {
      projectName: 'Example SaaS Project',
      domain: 'northstarlabs.com',
      industry: 'SaaS',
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
    }
  });

  assert.equal(result.agent, 'PlannerAgent');
  assert.equal(result.result.projectSummary.projectName, 'Example SaaS Project');
  assert.equal(result.result.seoObjective.includes('Example SaaS Project'), true);
  assert.equal(result.result.monthlyTargetBreakdown.trafficPerMonth, 1200);
  assert.equal(result.result.weeklyExecutionRoadmap.length > 0, true);
  assert.equal(result.result.recommendedDiscoveryCategories.includes('guest_posts'), true);
  assert.equal(result.result.nextRecommendedAgent, 'BacklinkAgent');
  assert.equal(result.result.warnings.length, 0);

  const fallback = await agent.run({}, {
    project: {
      projectName: 'Fallback Project',
      domain: 'fallback.example',
      industry: 'Local Services',
      targetCountry: 'United Kingdom',
      competitors: ['competitor.example']
    }
  });

  assert.equal(fallback.result.warnings[0].code, 'GOALS_MISSING');
  assert.equal(fallback.result.monthlyTargetBreakdown.trafficPerMonth, 500);
  assert.equal(goalsService.normalizeGoals(fallback.result.goalContext).targetCountry, 'United Kingdom');
});
