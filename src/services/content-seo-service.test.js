import assert from 'node:assert/strict';
import test from 'node:test';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import {
  calculateReviewState,
  createContentAnalysisSnapshot,
  createContentBrief,
  createContentItem,
  createContentOpportunity,
  createContentSeoSignals
} from '../models/content-seo.js';
import { MONGO_INDEX_DEFINITIONS } from '../storage/mongo-index-manager.js';
import { ContentAnalysisProcessor, ContentOpportunityProcessor, KeywordUsageAnalysisService, detectContentCannibalization } from './content-seo-service.js';
import { contentGapSerpResults, contentSeoContext, createContentSeoDemoRuntime, seedContentSeo } from '../content-seo/content-seo-demo-runtime.js';

test('ContentItem model validates type/status, preserves scoped keyword/page fields, and avoids article body storage', () => {
  const item = createContentItem({ organizationId: 'org', projectId: 'project', title: 'CV Maker Guide', contentType: 'guide', status: 'draft', primaryKeywordId: 'keyword', secondaryKeywordIds: ['secondary'], searchIntent: 'commercial' });
  assert.equal(item.slug, 'cv-maker-guide');
  assert.equal(item.searchIntent, 'commercial');
  assert.equal(Object.hasOwn(item, 'body'), false);
  assert.throws(() => createContentItem({ organizationId: 'org', projectId: 'project', contentType: 'article' }), /Invalid content type/);
  assert.throws(() => createContentItem({ organizationId: 'org', projectId: 'project', status: 'live' }), /Invalid content status/);
});

test('content inventory enforces same-project page and keyword mappings and returns zeroed empty summary', async () => {
  const runtime = await createContentSeoDemoRuntime('content-inventory-test');
  const seeded = await seedContentSeo(runtime);
  const empty = await runtime.contentInventoryService.getInventorySummary({ organizationId: 'seo-org-b', projectId: 'seo-project-b' });
  assert.equal(empty.total, 0);
  assert.equal(empty.withoutPrimaryKeyword, 0);
  await assert.rejects(() => runtime.contentInventoryService.mapToPage(seeded.mapped.id, seeded.page.id, { organizationId: 'seo-org-b', projectId: 'seo-project-b' }), /Content item not found/);
  await assert.rejects(() => runtime.contentInventoryService.assignKeywords(seeded.mapped.id, { primaryKeywordId: seeded.keywordA.id }, { organizationId: 'seo-org-b', projectId: 'seo-project-b' }), /Content item not found/);
});

test('content analysis snapshots are immutable and reuse TechnicalPageSnapshot without network calls', async () => {
  const runtime = await createContentSeoDemoRuntime('content-analysis-test');
  const seeded = await seedContentSeo(runtime);
  const result = await runtime.contentInventoryService.analyzeContent(seeded.mapped.id, contentSeoContext);
  assert.equal(result.technicalSnapshotReused, true);
  assert.equal(result.snapshot.sourceSnapshotId, 'tech-content-a');
  assert.equal(result.snapshot.analysis.keywordUsage.primary.inH1, true);
  assert.throws(() => { result.snapshot.analysis.title = 'mutate'; }, TypeError);
  const processor = new ContentAnalysisProcessor({ contentInventoryService: runtime.contentInventoryService });
  const registry = new JobProcessorRegistry({ processors: [processor] });
  assert.ok(registry.resolve({ jobType: 'content_analysis' }));
  const processed = await processor.process({ jobType: 'content_analysis', payload: { contentItemId: seeded.mapped.id } }, contentSeoContext);
  assert.equal(processed.networkCalls, 0);
});

test('keyword usage detects title, H1, headings, and body occurrences deterministically', () => {
  const usage = new KeywordUsageAnalysisService().analyze({
    contentItem: { primaryKeywordId: 'keyword-a' },
    primaryKeyword: { id: 'keyword-a', keyword: 'CV Maker' },
    secondaryKeywords: [{ id: 'keyword-b', keyword: 'Resume Builder' }],
    analysis: { title: 'Best CV Maker', headings: [{ level: 1, text: 'CV Maker' }, { level: 2, text: 'Resume Builder comparison' }], text: 'Use a CV Maker for hiring documents.' }
  });
  assert.equal(usage.primary.inTitle, true);
  assert.equal(usage.primary.inH1, true);
  assert.equal(usage.primary.inText, true);
  assert.equal(usage.secondary[0].inHeadings, true);
});

test('keyword/content alignment, cannibalization, review_due, and opportunity dedupe are deterministic', async () => {
  const runtime = await createContentSeoDemoRuntime('content-opportunity-test');
  const seeded = await seedContentSeo(runtime, { withOpportunities: true });
  await runtime.contentInventoryService.analyzeContent(seeded.mapped.id, contentSeoContext);
  const alignment = await runtime.contentInventoryService.alignmentService.analyzeProject(contentSeoContext);
  assert.ok(alignment.keywordTargetingMultipleContentItems.some((item) => item.keywordId === seeded.keywordA.id));
  assert.ok(alignment.contentWithoutPrimaryKeyword.includes('content-c'));
  const trackedKeywordA = await runtime.repositories.seoKeywords.findById(seeded.keywordA.id);
  const conflicts = detectContentCannibalization([trackedKeywordA], await runtime.repositories.contentItems.list({ organizationId: contentSeoContext.organizationId, projectId: contentSeoContext.projectId }));
  assert.equal(conflicts[0].potentialConflict, true);
  const first = await runtime.contentInventoryService.opportunityDetectionService.detectAndPersist(contentSeoContext);
  const second = await runtime.contentInventoryService.opportunityDetectionService.detectAndPersist(contentSeoContext);
  assert.equal(first.opportunities.length, second.opportunities.length);
  assert.ok(first.opportunities.some((item) => item.opportunityType === 'content_refresh' && ['review_due', 'stale'].includes(item.evidence.reviewState)));
});

test('SERP and competitor content gap evidence is only produced from existing snapshots', async () => {
  const runtime = await createContentSeoDemoRuntime('content-serp-gap-test');
  const seeded = await seedContentSeo(runtime);
  const before = await runtime.contentInventoryService.opportunityDetectionService.detect(contentSeoContext);
  assert.equal(before.some((item) => item.opportunityType === 'competitor_content_gap' && item.keywordId === seeded.keywordB.id), false);
  await runtime.seoIntelligenceService.recordSerpSnapshot({ id: 'serp-gap', keywordId: seeded.keywordB.id, marketId: seeded.market.id, provider: 'fixture', results: contentGapSerpResults(), projectPosition: null }, contentSeoContext);
  await runtime.contentInventoryService.updateStatus(seeded.draft.id, 'archived', contentSeoContext);
  const after = await runtime.contentInventoryService.opportunityDetectionService.detect(contentSeoContext);
  assert.ok(after.some((item) => item.opportunityType === 'competitor_content_gap' && item.keywordId === seeded.keywordB.id));
});

test('ContentOpportunity and ContentBrief models preserve statuses and reject fabricated subjective scores', () => {
  const opportunity = createContentOpportunity({ organizationId: 'org', projectId: 'project', opportunityType: 'metadata_alignment', evidence: { primaryKeywordInTitle: false } });
  const brief = createContentBrief({ organizationId: 'org', projectId: 'project', keywordId: 'keyword', title: 'Brief', recommendedSections: [], serpEvidence: {} });
  const signals = createContentSeoSignals({ contentItem: createContentItem({ organizationId: 'org', projectId: 'project', primaryKeywordId: 'keyword' }), latestAnalysis: null, reviewState: 'unknown' });
  assert.equal(opportunity.status, 'new');
  assert.equal(brief.status, 'draft');
  assert.equal(Object.hasOwn(signals, 'score'), false);
});

test('deterministic brief builder uses keyword and SERP evidence without AI calls', async () => {
  const runtime = await createContentSeoDemoRuntime('content-brief-test');
  const seeded = await seedContentSeo(runtime);
  const result = await runtime.contentInventoryService.createDraftBrief({ keywordId: seeded.keywordA.id, contentItemId: seeded.mapped.id }, contentSeoContext);
  assert.equal(result.brief.searchIntent, seeded.keywordA.intent);
  assert.ok(result.brief.serpEvidence.results.length > 0);
  assert.equal(result.brief.metadata.aiCalls || 0, 0);
  await runtime.contentInventoryService.approveBrief(result.brief.id, contentSeoContext);
  const events = await runtime.domainEventService.list({ organizationId: contentSeoContext.organizationId });
  assert.ok(events.events.some((event) => event.eventType === 'content_brief_approved'));
});

test('ContentOpportunity to Task flow prevents duplicate task creation and audits actions', async () => {
  const runtime = await createContentSeoDemoRuntime('content-task-test');
  await seedContentSeo(runtime, { withOpportunities: true });
  const detected = await runtime.contentInventoryService.opportunityDetectionService.detectAndPersist(contentSeoContext);
  const opportunity = detected.opportunities.find((item) => item.opportunityType === 'content_without_keyword');
  await runtime.contentInventoryService.acceptOpportunity(opportunity.id, contentSeoContext);
  const first = await runtime.contentInventoryService.convertOpportunityToTask(opportunity.id, contentSeoContext);
  const second = await runtime.contentInventoryService.convertOpportunityToTask(opportunity.id, contentSeoContext);
  assert.equal(first.task.category, 'content');
  assert.equal(second.duplicateTask, true);
  const audit = await runtime.auditService.list({ organizationId: contentSeoContext.organizationId, limit: 100 });
  assert.ok(audit.events.some((event) => event.action === 'content_opportunity_converted_to_task'));
});

test('tenant isolation and storage parity cover content repositories and Mongo indexes', async () => {
  const csv = await createContentSeoDemoRuntime('content-parity-test-csv');
  const memory = await createContentSeoDemoRuntime('content-parity-test-memory', { provider: 'mock-database' });
  await seedContentSeo(csv, { withOpportunities: true });
  await seedContentSeo(memory, { withOpportunities: true });
  const left = await csv.contentInventoryService.getProjectContentSeoSummary(contentSeoContext);
  const right = await memory.contentInventoryService.getProjectContentSeoSummary(contentSeoContext);
  assert.deepEqual(left.inventory, right.inventory);
  await assert.rejects(() => csv.contentInventoryService.getContentItem('content-a', { organizationId: 'seo-org-b', projectId: 'seo-project-b' }), /Content item not found/);
  for (const collectionName of ['content_items', 'content_analysis_snapshots', 'content_opportunities', 'content_briefs']) assert.ok(MONGO_INDEX_DEFINITIONS[collectionName]);
  assert.equal(Number.isFinite(left.inventory.total), true);
  assert.equal(JSON.stringify(left).includes('NaN'), false);
  assert.ok(new JobProcessorRegistry({ processors: [new ContentOpportunityProcessor({ contentInventoryService: csv.contentInventoryService })] }).resolve({ jobType: 'content_opportunity_scan' }));
});

test('ContentAnalysisSnapshot helper remains append-only by contract', () => {
  const snapshot = createContentAnalysisSnapshot({ organizationId: 'org', projectId: 'project', contentItemId: 'content', analysis: { title: 'Title' } });
  assert.equal(snapshot.analysis.title, 'Title');
  assert.throws(() => { snapshot.metadata.changed = true; }, TypeError);
  assert.equal(calculateReviewState({ status: 'published', publishedAt: '2026-01-01T00:00:00.000Z' }, null, { now: '2026-09-01T00:00:00.000Z', reviewDueDays: 30, staleDays: 365 }), 'review_due');
});
