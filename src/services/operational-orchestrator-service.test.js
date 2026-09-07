import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoContext } from './operational-demo-fixtures.js';

test('operational run records stages, metrics, timeline, and healthy status', async () => {
  const context = await createDemoContext();
  const result = await context.orchestrator.runFullSeoCycle(context.project.id, { workflowId: 'test-workflow' });
  assert.equal(result.status, 'completed');
  assert.equal(result.health, 'healthy');
  assert.equal(result.metrics.tasksGenerated, 1);
  assert.equal(result.metrics.executedTasks, 1);
  assert.equal(result.stageSummary.planning.status, 'completed');
  assert.ok(result.timeline.some((entry) => entry.event === 'run_completed'));
});

test('approval pauses and resume reuses the same task and run', async () => {
  const context = await createDemoContext({ sensitive: true });
  const waiting = await context.orchestrator.runFullSeoCycle(context.project.id, { workflowId: 'test-resume' });
  assert.equal(waiting.status, 'waiting_approval');
  assert.equal(waiting.health, 'waiting');
  context.approve();
  const resumed = await context.orchestrator.resumeRun(waiting.runId);
  assert.equal(resumed.runId, waiting.runId);
  assert.equal(resumed.status, 'completed');
  assert.equal(context.getExecutionCount(), 1);
});

test('critical failure preserves run history and cancellation blocks work', async () => {
  const failureContext = await createDemoContext({ planningFailure: true });
  const failed = await failureContext.orchestrator.runFullSeoCycle(failureContext.project.id);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.stageSummary.planning.status, 'failed');
  assert.ok(failed.errors.length > 0);

  const cancellationContext = await createDemoContext();
  const pending = await cancellationContext.orchestrator.createRun(cancellationContext.project.id, 'full_seo_cycle', {});
  const cancelled = await cancellationContext.orchestrator.cancelRun(pending.id, { role: 'owner' });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancellationContext.getExecutionCount(), 0);
  await assert.rejects(() => cancellationContext.orchestrator.resumeRun(pending.id), /cannot be resumed/);
});
