import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { SeoImpactObservationProcessor } from './seo-impact-service.js';
import { createSeoImpactDemoRuntime, impactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

const runtime = await createSeoImpactDemoRuntime('impact-job-demo');
const seeded = await seedSeoImpact(runtime);
const input = { organizationId: impactContext.organizationId, projectId: impactContext.projectId, jobType: 'impact_observation_evaluate', jobName: 'Evaluate impact', status: 'ready', payload: { changeId: seeded.change.id }, idempotencyKey: 'impact-job-demo' };
const created = await runtime.jobService.createJob(input, impactContext);
const duplicate = await runtime.jobService.createJob(input, impactContext);
const processor = new SeoImpactObservationProcessor({ impactService: runtime.seoImpactService });
const result1 = await processor.process(created.job, impactContext);
const observations = await runtime.repositories.seoImpactObservations.listForChange(seeded.change.id, { organizationId: impactContext.organizationId, projectId: impactContext.projectId });
const result = { jobsCreated: created.created ? 1 : 0, jobsCompleted: result1.success ? 1 : 0, observationsCompleted: observations.filter((item) => item.status === 'completed').length, processorResolved: Boolean(new JobProcessorRegistry({ processors: [processor] }).resolve(created.job)), duplicateExecutions: duplicate.duplicate ? 0 : 1, duplicateObservations: observations.length === 1 ? 0 : observations.length - 1, causalClaimsGenerated: observations.every((item) => item.causalAttribution === 'not_established') ? 0 : 1, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.jobsCompleted !== 1 || result.duplicateExecutions || result.duplicateObservations || result.causalClaimsGenerated) process.exitCode = 1;
