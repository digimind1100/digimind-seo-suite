import { contentSeoContext, createContentSeoDemoRuntime, seedContentSeo } from '../content-seo/content-seo-demo-runtime.js';

const runtime = await createContentSeoDemoRuntime('content-task-demo');
await seedContentSeo(runtime, { withOpportunities: true });
const detected = await runtime.contentInventoryService.opportunityDetectionService.detectAndPersist(contentSeoContext);
const opportunity = detected.opportunities.find((item) => item.opportunityType === 'content_without_keyword') || detected.opportunities[0];
await runtime.contentInventoryService.acceptOpportunity(opportunity.id, contentSeoContext);
const first = await runtime.contentInventoryService.convertOpportunityToTask(opportunity.id, contentSeoContext);
const second = await runtime.contentInventoryService.convertOpportunityToTask(opportunity.id, contentSeoContext);
const result = {
  opportunitiesAccepted: 1,
  tasksCreated: first.task ? 1 : 0,
  duplicateTasks: second.duplicateTask ? 0 : 1,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (result.tasksCreated !== 1 || result.duplicateTasks !== 0) process.exitCode = 1;
