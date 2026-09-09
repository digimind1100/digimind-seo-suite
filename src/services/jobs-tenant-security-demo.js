import { createJobsDemoRuntime, demoContext, demoJob } from './jobs-demo-runtime.js';

async function main() {
  const runtime = await createJobsDemoRuntime('jobs-tenant-security-demo');
  const created = await runtime.jobService.createJob(demoJob({ id: 'org-a-job' }), demoContext);
  const orgB = { userId: 'org-b-user', role: 'owner', organizationId: 'org-b', projectId: 'org-b-project' };
  const read = await runtime.jobService.getJob(created.job.id, orgB);
  const cancel = await runtime.jobService.cancelJob(created.job.id, orgB);
  const claim = await runtime.jobService.claimJob(created.job.id, 'worker-b', orgB);
  const result = {
    crossTenantLeaks: read.job ? 1 : 0,
    authorizationBypasses: cancel.success || claim.claimed ? 1 : 0,
    warnings: [],
    errors: !read.job && !cancel.success && !claim.claimed ? [] : ['Tenant security demo validation failed.']
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
