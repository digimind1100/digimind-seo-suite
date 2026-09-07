import { createDemoContext } from './operational-demo-fixtures.js';

const context = await createDemoContext();
const result = await context.orchestrator.runFullSeoCycle(context.project.id, { workflowId: 'demo-operational-workflow' });
console.log(JSON.stringify({ status: result.status, health: result.health, warnings: result.warnings, errors: result.errors, metrics: result.metrics }, null, 2));
if (result.status !== 'completed' || result.health !== 'healthy' || result.warnings.length || result.errors.length) process.exitCode = 1;
