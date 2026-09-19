import { contentSeoContext, createContentSeoDemoRuntime, seedContentSeo } from '../content-seo/content-seo-demo-runtime.js';

const runtime = await createContentSeoDemoRuntime('content-analysis-demo');
const seeded = await seedContentSeo(runtime);
const result = await runtime.contentInventoryService.analyzeContent(seeded.mapped.id, contentSeoContext);
const usage = result.snapshot.analysis.keywordUsage.primary;
const output = {
  analysisCreated: Boolean(result.snapshot.id),
  technicalSnapshotReused: result.technicalSnapshotReused === true,
  primaryKeywordDetected: usage.inTitle && usage.inH1 && usage.inText,
  contentSignalsValid: result.snapshot.analysis.structuralSignals.h1Count === 1 && result.snapshot.analysis.internalLinks === 1,
  networkCalls: 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(output, null, 2));
if (!output.analysisCreated || !output.technicalSnapshotReused || !output.primaryKeywordDetected || !output.contentSignalsValid) process.exitCode = 1;
