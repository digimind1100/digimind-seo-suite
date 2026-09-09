import { FailOnceProcessor } from '../jobs/deterministic-job-processors.js';
import { createJobsDemoRuntime, demoContext, demoJob } from './jobs-demo-runtime.js';

async function main() {
  const processor = new FailOnceProcessor();
  const runtime = await createJobsDemoRuntime('jobs-retry-demo', { processors: [processor] });
  const created = await runtime.jobService.createJob(demoJob({ retryPolicy: { backoffType: 'fixed', baseDelayMs: 60000 } }), demoContext);
  const first = await runtime.dispatchService.dispatch(created.job.id, 'worker-a', demoContext);
  runtime.clock.advance(60000);
  const promoted = await runtime.schedulerService.evaluateDueJobs(runtime.clock.now(), { organizationId: demoContext.organizationId });
  const second = await runtime.dispatchService.dispatch(created.job.id, 'worker-a', demoContext);
  const final = await runtime.jobService.getJob(created.job.id, demoContext);
  const result = {
    retryScheduled: first.job.status === 'waiting_retry',
    retryPromoted: promoted.promotedJobs === 1,
    finalStatus: final.job.status,
    attempts: final.job.attemptNumber,
    warnings: [],
    errors: second.success && final.job.status === 'completed' && final.job.attemptNumber === 2 ? [] : ['Retry demo validation failed.']
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
