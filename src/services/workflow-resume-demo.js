import { createDemoContext } from './operational-demo-fixtures.js';

const context = await createDemoContext({ sensitive: true });
const waiting = await context.orchestrator.runFullSeoCycle(context.project.id, { workflowId: 'demo-resume-workflow' });
context.approve();
const resumed = await context.orchestrator.resumeRun(waiting.runId);
const sameEntities = waiting.runId === resumed.runId && waiting.metadata.data.taskIds[0] === context.taskId && context.approvalId === 'demo-approval-1';
console.log(JSON.stringify({ initialStatus: waiting.status, finalStatus: resumed.status, health: resumed.health, sameRun: waiting.runId === resumed.runId, taskId: context.taskId, approvalId: context.approvalId, workerExecutions: context.getExecutionCount(), warnings: resumed.warnings, errors: resumed.errors }, null, 2));
if (waiting.status !== 'waiting_approval' || resumed.status !== 'completed' || !sameEntities || context.getExecutionCount() !== 1) process.exitCode = 1;
