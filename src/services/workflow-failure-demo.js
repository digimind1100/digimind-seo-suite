import { createDemoContext } from './operational-demo-fixtures.js';

const planning = await createDemoContext({ planningFailure: true });
const planningFailure = await planning.orchestrator.runFullSeoCycle(planning.project.id, { workflowId: 'demo-planning-failure' });
const worker = await createDemoContext({ workerFailure: true });
const workerFailure = await worker.orchestrator.runFullSeoCycle(worker.project.id, { workflowId: 'demo-worker-failure' });
const cancelled = await createDemoContext();
const cancelledRun = await cancelled.orchestrator.createRun(cancelled.project.id, 'full_seo_cycle', { workflowId: 'demo-cancellation' });
const cancelledResult = await cancelled.orchestrator.cancelRun(cancelledRun.id, { role: 'owner' });
console.log(JSON.stringify({ planning: { status: planningFailure.status, stage: planningFailure.currentStage, errors: planningFailure.errors }, worker: { status: workerFailure.status, health: workerFailure.health, failedExecutions: workerFailure.metrics.failedExecutions }, cancellation: { status: cancelledResult.status, workerExecutions: cancelled.getExecutionCount() } }, null, 2));
if (planningFailure.status !== 'failed' || workerFailure.status !== 'completed_with_warnings' || cancelledResult.status !== 'cancelled') process.exitCode = 1;
