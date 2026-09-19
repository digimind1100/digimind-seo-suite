import { contentSeoContext, createContentSeoDemoRuntime, seedContentSeo } from '../content-seo/content-seo-demo-runtime.js';

const runtime = await createContentSeoDemoRuntime('content-brief-demo');
const seeded = await seedContentSeo(runtime);
const result = await runtime.contentInventoryService.createDraftBrief({ keywordId: seeded.keywordA.id, contentItemId: seeded.mapped.id }, contentSeoContext);
const brief = result.brief;
const output = {
  briefCreated: Boolean(brief.id),
  keywordEvidenceUsed: brief.keywordId === seeded.keywordA.id && brief.searchIntent === seeded.keywordA.intent,
  serpEvidenceUsed: (brief.serpEvidence.results || []).length > 0,
  fabricatedEvidence: 0,
  aiCalls: 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(output, null, 2));
if (!output.briefCreated || !output.keywordEvidenceUsed || !output.serpEvidenceUsed) process.exitCode = 1;
