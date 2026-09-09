import { DeterministicSuccessProcessor } from '../jobs/deterministic-job-processors.js';
import { createJobsDemoRuntime, demoContext, demoJob } from './jobs-demo-runtime.js';

async function main() {
  const processor = new DeterministicSuccessProcessor({ supportedJobTypes: ['task_execution'] });
  const runtime = await createJobsDemoRuntime('jobs-idempotency-demo', { processors: [processor] });
  const first = await runtime.jobService.createJob(demoJob(), demoContext);
  const second = await runtime.jobService.createJob(demoJob({ id: 'duplicate-job' }), demoContext);
  await runtime.dispatchService.dispatch(first.job.id, 'worker-a', demoContext);
  const duplicateDispatch = await runtime.dispatchService.dispatch(second.job.id, 'worker-a', demoContext);
  const jobs = await runtime.jobService.listJobs({}, demoContext);
  const result = {
    jobsCreated: jobs.jobs.length,
    duplicatesPrevented: second.duplicate ? 1 : 0,
    duplicateExecutions: duplicateDispatch.executed ? 1 : 0,
    warnings: [],
    errors: jobs.jobs.length === 1 && second.duplicate && processor.executions === 1 ? [] : ['Idempotency demo validation failed.']
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
