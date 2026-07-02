import test from 'node:test';
import assert from 'node:assert/strict';
import { ReportingService } from './reporting-service.js';

test('reporting service generates structured project, goals, prospects, scoring, and planner reports', () => {
  const service = new ReportingService();

  const report = service.generateReport({
    project: {
      projectName: 'Example SaaS Project',
      domain: 'northstarlabs.com',
      status: 'active'
    },
    goalsSummary: {
      monthlyTargetSummary: {
        traffic: 1200,
        backlinks: 8,
        authority: 55
      }
    },
    prospects: [{ domain: 'example.com' }, { domain: 'demo.com' }],
    scoredProspects: [{ score: { finalPriorityScore: 82 } }, { score: { finalPriorityScore: 64 } }],
    plannerOutput: {
      output: {
        result: {
          monthlyTargetBreakdown: {
            trafficPerMonth: 1200,
            backlinksPerMonth: 8
          }
        }
      }
    }
  });

  assert.equal(report.projectSummaryReport.projectName, 'Example SaaS Project');
  assert.equal(report.goalsReport.summary.traffic, 1200);
  assert.equal(report.prospectSummaryReport.totalProspects, 2);
  assert.equal(report.scoringSummaryReport.highestScore, 82);
  assert.equal(report.plannerStrategyReport.monthlyTargetBreakdown.trafficPerMonth, 1200);
  assert.equal(typeof report.textSummary, 'string');
});
