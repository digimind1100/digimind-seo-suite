import test from 'node:test';
import assert from 'node:assert/strict';
import { SeoGoalsService } from './seo-goals-service.js';

test('seo goals service validates, normalizes, and summarizes goals', () => {
  const service = new SeoGoalsService();

  const normalized = service.normalizeGoals({
    targetMonthlyTraffic: 1200,
    targetMonthlyBacklinks: 8,
    targetAuthorityScore: 55,
    targetKeywords: ['seo audit', 'link building'],
    targetCountry: 'Pakistan',
    timeframeMonths: 3
  });

  assert.equal(normalized.targetCountry, 'Pakistan');
  assert.deepEqual(normalized.targetKeywords, ['seo audit', 'link building']);

  const summary = service.calculateMonthlyTargetSummary(normalized);
  assert.equal(summary.monthlyTargetSummary.traffic, 1200);

  const breakdown = service.calculateWeeklyTargetBreakdown(normalized);
  assert.equal(breakdown.timeframeMonths, 3);

  const status = service.generateGoalStatus(normalized);
  assert.equal(status.status, 'planned');

  assert.throws(() => service.normalizeGoals({
    targetMonthlyTraffic: 0,
    targetMonthlyBacklinks: 2,
    targetAuthorityScore: 60,
    targetKeywords: 'not-an-array',
    targetCountry: 'Pakistan',
    timeframeMonths: 2
  }), /positive numbers/i);
});
