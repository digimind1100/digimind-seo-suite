import { createJobsDemoRuntime, demoContext, demoJob } from './jobs-demo-runtime.js';

async function main() {
  const runtime = await createJobsDemoRuntime('jobs-claim-safety-demo');
  const created = await runtime.jobService.createJob(demoJob(), demoContext);
  const workerA = await runtime.jobService.claimJob(created.job.id, 'worker-a', demoContext);
  const workerBBlocked = await runtime.jobService.claimJob(created.job.id, 'worker-b', demoContext);
  runtime.clock.advance(60001);
  const workerB = await runtime.jobService.claimJob(created.job.id, 'worker-b', demoContext);
  await runtime.jobService.completeJob(created.job.id, 'completed', demoContext);
  const secondComplete = await runtime.jobService.completeJob(created.job.id, 'completed-again', demoContext);
  const result = {
    concurrentClaims: workerA.claimed && workerBBlocked.claimed ? 1 : 0,
    reclaimAfterExpiry: workerB.claimed,
    duplicateExecutions: secondComplete.success ? 1 : 0,
    warnings: [],
    errors: workerA.claimed && !workerBBlocked.claimed && workerB.claimed && !secondComplete.success ? [] : ['Claim safety demo validation failed.']
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
