import { createTechnicalSeoDemoRuntime, technicalSeoContext } from '../technical-seo/technical-seo-demo-runtime.js';

const runtime = await createTechnicalSeoDemoRuntime('technical-seo-issues-demo');
const pages = ['page-missing-title', 'page-missing-meta', 'page-multiple-h1', 'page-no-canonical', 'page-noindex', 'page-404', 'page-500', 'page-http', 'page-missing-alt'];
for (const page of pages) await runtime.technicalSeoService.fetchProjectPage(page, technicalSeoContext);
const issues = await runtime.technicalSeoService.listIssues(technicalSeoContext);
const expected = ['NO_TITLE', 'NO_META_DESCRIPTION', 'MULTIPLE_H1', 'NO_CANONICAL', 'NOINDEX_PAGE', 'PAGE_4XX', 'PAGE_5XX', 'HTTP_PAGE', 'MISSING_IMAGE_ALT'];
const codes = new Set(issues.map((issue) => issue.issueCode));
const severityCounts = issues.reduce((acc, issue) => ({ ...acc, [issue.severity]: (acc[issue.severity] || 0) + 1 }), {});
const result = {
  issueCodesCorrect: expected.every((code) => codes.has(code)),
  severityCountsCorrect: severityCounts.error >= 2 && severityCounts.warning >= 4,
  falsePositiveCount: expected.filter((code) => !codes.has(code)).length,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.issueCodesCorrect || !result.severityCountsCorrect || result.falsePositiveCount !== 0) process.exitCode = 1;
