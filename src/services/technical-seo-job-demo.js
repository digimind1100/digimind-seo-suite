import { JobDispatchService } from './job-dispatch-service.js';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { TechnicalPageFetchProcessor } from '../jobs/technical-page-fetch-processor.js';
import { createTechnicalSeoDemoRuntime, technicalSeoContext } from '../technical-seo/technical-seo-demo-runtime.js';

const runtime = await createTechnicalSeoDemoRuntime('technical-seo-job-demo');
const processor = new TechnicalPageFetchProcessor({ technicalSeoService: runtime.technicalSeoService });
const dispatchService = new JobDispatchService({ jobService: runtime.jobService, processorRegistry: new JobProcessorRegistry({ processors: [processor] }) });
const created = await runtime.jobService.createJob({ id: 'technical-job-demo', jobType: 'technical_page_fetch', jobName: 'Fetch technical page', projectId: technicalSeoContext.projectId, payload: { projectPageId: 'page-good' }, ownership: { ownerType: 'project', ownerId: technicalSeoContext.projectId }, idempotencyKey: 'technical:page-good' }, technicalSeoContext);
const first = await dispatchService.dispatch(created.job.id, 'technical-worker', technicalSeoContext);
const second = await dispatchService.dispatch(created.job.id, 'technical-worker', technicalSeoContext);
const snapshots = await runtime.repositories.technicalPageSnapshots.list({ organizationId: technicalSeoContext.organizationId, projectId: technicalSeoContext.projectId });
const result = { jobsCreated: created.created ? 1 : 0, jobsCompleted: first.job?.status === 'completed' ? 1 : 0, snapshotsCreated: snapshots.length, duplicateExecutions: second.executed ? 1 : 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.jobsCreated !== 1 || result.jobsCompleted !== 1 || result.snapshotsCreated !== 1 || result.duplicateExecutions !== 0) process.exitCode = 1;
