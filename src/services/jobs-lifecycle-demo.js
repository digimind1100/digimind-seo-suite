import { DeterministicSuccessProcessor } from '../jobs/deterministic-job-processors.js';
import { createJobsDemoRuntime, demoContext, demoJob } from './jobs-demo-runtime.js';

async function main() {
  const processor = new DeterministicSuccessProcessor({ supportedJobTypes: ['task_execution'] });
  const runtime = await createJobsDemoRuntime('jobs-lifecycle-demo', { processors: [processor] });
  const created = await runtime.jobService.createJob(demoJob(), demoContext);
  const claimed = await runtime.jobService.claimJob(created.job.id, 'worker-a', demoContext);
  await runtime.jobService.repository.releaseClaim(created.job.id, { claimedBy: 'worker-a' });
  const dispatched = await runtime.dispatchService.dispatch(created.job.id, 'worker-a', demoContext);
  const second = await runtime.dispatchService.dispatch(created.job.id, 'worker-a', demoContext);
  const final = await runtime.jobService.getJob(created.job.id, demoContext);
  const result = {
    created: created.created,
    claimed: claimed.claimed,
    completed: final.job.status === 'completed',
    finalStatus: final.job.status,
    duplicateExecutions: second.executed ? 1 : 0,
    warnings: [],
    errors: final.job.status === 'completed' && processor.executions === 1 ? [] : ['Job lifecycle demo validation failed.']
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
