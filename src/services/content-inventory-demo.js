import { contentSeoContext, createContentSeoDemoRuntime, seedContentSeo } from '../content-seo/content-seo-demo-runtime.js';

const runtime = await createContentSeoDemoRuntime('content-inventory-demo');
await seedContentSeo(runtime);
const summary = await runtime.contentInventoryService.getInventorySummary(contentSeoContext);
const result = {
  contentItemsCreated: summary.total,
  mappedContent: summary.mappedToPages,
  primaryKeywordsAssigned: summary.withPrimaryKeyword,
  inventoryCountsCorrect: summary.total >= 2 && summary.mappedToPages >= 1 && summary.withPrimaryKeyword >= 1,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.inventoryCountsCorrect) process.exitCode = 1;
