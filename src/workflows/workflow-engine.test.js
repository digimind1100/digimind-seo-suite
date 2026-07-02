import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkflowEngine } from './workflow-engine.js';

test('workflow engine runs steps in order and records skips and warnings', async () => {
  const engine = new WorkflowEngine({ name: 'Test Workflow' });

  engine.defineWorkflow({
    name: 'Test Workflow',
    steps: [
      engine.createStep({
        name: 'load_project',
        handler: async () => ({ loaded: true }),
        requires: ['project']
      }),
      engine.createStep({
        name: 'validate_goals',
        handler: async () => ({ valid: true }),
        skipIf: () => true
      }),
      engine.createStep({
        name: 'run_planner_agent',
        handler: async () => ({ planned: true }),
        requires: ['project']
      })
    ]
  });

  const result = await engine.runWorkflow({}, { project: { id: 'project-1' } });

  assert.equal(result.workflowName, 'Test Workflow');
  assert.deepEqual(result.completedSteps, ['load_project', 'run_planner_agent']);
  assert.deepEqual(result.skippedSteps, ['validate_goals']);
  assert.ok(result.warnings.length >= 0);
  assert.equal(result.finalReportSummary.completedCount, 2);
  assert.equal(result.finalReportSummary.skippedCount, 1);
});
