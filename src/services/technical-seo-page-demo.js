import { createTechnicalSeoDemoRuntime, technicalSeoContext } from '../technical-seo/technical-seo-demo-runtime.js';

const runtime = await createTechnicalSeoDemoRuntime('technical-seo-page-demo');
const result = await runtime.technicalSeoService.fetchProjectPage('page-good', technicalSeoContext);
const summary = {
  snapshotCreated: Boolean(result.snapshot?.id),
  statusCode: result.snapshot.statusCode,
  indexable: result.snapshot.technicalSignals.indexable,
  issuesDetected: result.issues.length,
  internalLinksDetected: result.snapshot.pageData.links.filter((link) => link.linkType === 'internal').length,
  externalLinksDetected: result.snapshot.pageData.links.filter((link) => link.linkType === 'external').length,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(summary, null, 2));
if (!summary.snapshotCreated || summary.statusCode !== 200 || !summary.indexable || summary.internalLinksDetected < 1 || summary.externalLinksDetected < 1) process.exitCode = 1;
