import { createJobsDemoRuntime, demoContext, demoJob } from './jobs-demo-runtime.js';

async function main() {
  const runtime = await createJobsDemoRuntime('jobs-scheduler-demo', { clockValue: '2026-09-09T09:59:00.000Z' });
  const created = await runtime.jobService.scheduleJob(demoJob({ id: 'scheduled-job', scheduledFor: '2026-09-09T10:00:00.000Z', idempotencyKey: 'scheduled-demo' }), demoContext);
  const before = await runtime.jobService.getJob(created.job.id, demoContext);
  runtime.clock.set('2026-09-09T10:00:00.000Z');
  const first = await runtime.schedulerService.evaluateDueJobs(runtime.clock.now(), { organizationId: demoContext.organizationId });
  const second = await runtime.schedulerService.evaluateDueJobs(runtime.clock.now(), { organizationId: demoContext.organizationId });
  const after = await runtime.jobService.getJob(created.job.id, demoContext);
  const result = {
    beforeDueStatus: before.job.status,
    afterDueStatus: after.job.status,
    promotedJobs: first.promotedJobs,
    duplicatePromotions: second.promotedJobs,
    warnings: [],
    errors: before.job.status === 'scheduled' && after.job.status === 'ready' && first.promotedJobs === 1 && second.promotedJobs === 0 ? [] : ['Scheduler demo validation failed.']
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
