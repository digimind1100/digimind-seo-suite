import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { SearchPerformanceSyncProcessor } from './search-performance-service.js';
import { createSearchPerformanceDemoRuntime, performanceContext, seedSearchPerformance } from '../search-performance/search-performance-demo-runtime.js';

const runtime = await createSearchPerformanceDemoRuntime('performance-job-demo');
const seeded = await seedSearchPerformance(runtime, { sync: false });
const jobInput = { organizationId: performanceContext.organizationId, projectId: performanceContext.projectId, jobType: 'search_performance_sync', jobName: 'Search performance sync', status: 'ready', payload: { sourceId: seeded.source.id, periodStart: '2026-08-01', periodEnd: '2026-09-09', fetchAllPages: true, rowLimit: 2 }, idempotencyKey: 'perf-sync-demo' };
const created = await runtime.jobService.createJob(jobInput, performanceContext);
const duplicate = await runtime.jobService.createJob(jobInput, performanceContext);
const job = created.job;
const processor = new SearchPerformanceSyncProcessor({ ingestionService: runtime.searchPerformanceService });
const first = await processor.process(job, performanceContext);
const records = await runtime.repositories.searchPerformanceRecords.list({ organizationId: performanceContext.organizationId, projectId: performanceContext.projectId });
const result = { jobsCreated: created.created ? 1 : 0, jobsCompleted: first.success ? 1 : 0, syncRunsCompleted: (await runtime.repositories.performanceSyncRuns.list({ organizationId: performanceContext.organizationId, projectId: performanceContext.projectId, status: 'completed' })).length, recordsPersisted: records.length, duplicateExecutions: duplicate.duplicate ? 0 : 1, processorResolved: Boolean(new JobProcessorRegistry({ processors: [processor] }).resolve(job)), duplicateObservations: records.length === first.recordsPersisted ? 0 : Math.abs(records.length - first.recordsPersisted), warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.jobsCompleted !== 1 || result.recordsPersisted <= 0 || result.duplicateObservations) process.exitCode = 1;
