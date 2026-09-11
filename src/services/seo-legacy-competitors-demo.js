import { createSeoDemoRuntime, seoContext } from '../seo/seo-intelligence-demo-runtime.js';

const runtime = await createSeoDemoRuntime('seo-legacy-competitors-demo');
const report = await runtime.legacyCompetitorImportService.dryRun(seoContext);
const result = { ...report, duplicatesDetected: report.duplicates };
console.log(JSON.stringify(result, null, 2));
if (!result.dryRun || result.writesPerformed !== 0 || result.duplicatesDetected !== 1 || result.errors.length) process.exitCode = 1;
