import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JobDispatchService } from './job-dispatch-service.js';
import { TechnicalPageFetchProcessor } from '../jobs/technical-page-fetch-processor.js';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { AnalyticsAggregationService } from './analytics-aggregation-service.js';
import { createTechnicalPageSnapshot } from '../models/technical-seo.js';
import { SimpleHtmlParser } from '../technical-seo/html-parser.js';
import { MockPageFetchProvider, PageFetchProviderRegistry } from '../technical-seo/page-fetch-provider.js';
import { CanonicalAnalysisService, HeadingAnalysisService, IndexabilityService, MetadataAnalysisService } from '../technical-seo/analysis-services.js';
import { TechnicalSeoRuleRegistry } from '../technical-seo/rules.js';
import { classifyUrl, validateUrlSafety } from '../technical-seo/url-utils.js';
import { createTechnicalSeoDemoRuntime, technicalSeoContext, otherTechnicalSeoContext } from '../technical-seo/technical-seo-demo-runtime.js';

test('PageFetchProvider registry and mock provider normalize deterministic fetch results', async () => {
  const provider = new MockPageFetchProvider();
  const registry = new PageFetchProviderRegistry({ providers: [provider] });
  const result = await registry.fetch({ url: 'https://example.com/', maxBodyBytes: 10000 });
  assert.equal(registry.getDefault().providerName, 'mock-page-fetch');
  assert.equal(result.statusCode, 200);
  assert.equal(result.finalUrl, 'https://example.com/');
  assert.match(result.contentType, /text\/html/);
  assert.ok(Array.isArray(result.redirectChain));
  assert.equal(result.responseHeaders['content-type'].startsWith('text/html'), true);
});

test('HTML parser extracts normalized on-page data without leaking DOM objects', () => {
  const parser = new SimpleHtmlParser();
  const data = parser.parse('<html lang="en"><head><title> A title </title><meta name="description" content="Description text"><link rel="canonical" href="/x"><meta name="robots" content="noindex,nofollow"></head><body><h1>Main</h1><h2>Sub</h2><a href="/a" rel="nofollow">A</a><a href="mailto:x@y.com">Mail</a><img src="/i.png" alt=""><script type="application/ld+json">{"@type":"Article"}</script></body></html>', { pageUrl: 'https://example.com/base', projectDomain: 'example.com' });
  assert.equal(data.title, 'A title');
  assert.equal(data.metaDescription, 'Description text');
  assert.equal(data.canonicalUrl, 'https://example.com/x');
  assert.equal(data.robotsMeta.noindex, true);
  assert.equal(data.robotsMeta.nofollow, true);
  assert.equal(data.htmlLang, 'en');
  assert.deepEqual(data.headings.map((heading) => heading.level), [1, 2]);
  assert.equal(data.links[0].linkType, 'internal');
  assert.equal(data.links[1].linkType, 'mailto');
  assert.equal(data.images[0].alt, '');
  assert.deepEqual(data.structuredData[0], { types: ['Article'], validJson: true });
  const missingCanonical = parser.parse('<html><head><title>No Canonical</title></head><body></body></html>', { pageUrl: 'https://example.com/no-canonical', projectDomain: 'example.com' });
  assert.equal(missingCanonical.canonicalUrl, '');
});

test('URL classification and SSRF safety cover relative URLs, unsafe schemes, private ranges, and redirects', async () => {
  assert.equal(classifyUrl('/about', 'https://example.com/', 'example.com').linkType, 'internal');
  assert.equal(classifyUrl('https://other.example/', 'https://example.com/', 'example.com').linkType, 'external');
  assert.equal(classifyUrl('#top', 'https://example.com/', 'example.com').linkType, 'fragment');
  assert.equal(classifyUrl('tel:+1', 'https://example.com/', 'example.com').linkType, 'tel');
  for (const url of ['http://localhost/', 'http://127.0.0.1/', 'http://10.0.0.1/', 'http://172.16.0.1/', 'http://192.168.1.2/', 'http://169.254.1.1/', 'http://[::1]/', 'file:///tmp/x', 'ftp://example.com/x']) {
    assert.equal(validateUrlSafety(url).safe, false, url);
  }
  const provider = new MockPageFetchProvider({ fixtures: { 'https://example.com/redirect-private': { redirectChain: [{ from: 'https://example.com/redirect-private', to: 'http://127.0.0.1/', statusCode: 302 }] } } });
  const response = await provider.fetchPage({ url: 'https://example.com/redirect-private' });
  assert.match(response.metadata.error, /^unsafe_redirect/);
});

test('TechnicalPageSnapshot is immutable and analysis services are deterministic', () => {
  const snapshot = createTechnicalPageSnapshot({ organizationId: 'org', projectId: 'project', projectPageId: 'page', requestedUrl: 'http://example.com/', finalUrl: 'http://example.com/', statusCode: 200, contentType: 'text/html', pageData: { title: 'Short', metaDescription: '', headings: [{ level: 1, text: 'One' }, { level: 1, text: 'Two' }], images: [{ src: '/x.png' }], robotsMeta: { noindex: true } }, technicalSignals: { isHtml: true, redirected: false } });
  assert.throws(() => { snapshot.pageData.title = 'Changed'; }, /read only|Cannot assign/);
  assert.deepEqual(new IndexabilityService().evaluate(snapshot), { indexable: false, reasons: ['robots_noindex'] });
  assert.equal(new HeadingAnalysisService().analyze(snapshot).multipleH1, true);
  assert.equal(new MetadataAnalysisService().analyze(snapshot).titleStatus, 'short');
});

test('Technical SEO service records snapshots, issues, link discovery, audit events, and summaries', async () => {
  const runtime = await createTechnicalSeoDemoRuntime('technical-seo-service-test');
  const result = await runtime.technicalSeoService.fetchProjectPage('page-missing-alt', technicalSeoContext);
  assert.equal(result.snapshot.statusCode, 200);
  assert.equal(result.issues.some((issue) => issue.issueCode === 'MISSING_IMAGE_ALT'), true);
  assert.equal((await runtime.repositories.projectInternalLinks.count({ projectId: technicalSeoContext.projectId })), 0);
  const summary = await runtime.technicalSeoService.getProjectTechnicalSummary(technicalSeoContext);
  assert.equal(summary.pagesAnalyzed, 1);
  assert.equal(summary.warningIssues >= 1, true);
  assert.equal((await runtime.repositories.auditEvents.count({ action: 'technical_page_fetched' })), 1);
});

test('Rule registry detects status, redirect, metadata, canonical, noindex, language, security, and image issues', async () => {
  const runtime = await createTechnicalSeoDemoRuntime('technical-seo-rules-test');
  for (const pageId of ['page-missing-title', 'page-missing-meta', 'page-multiple-h1', 'page-no-canonical', 'page-noindex', 'page-404', 'page-500', 'page-http', 'page-missing-alt']) {
    await runtime.technicalSeoService.fetchProjectPage(pageId, technicalSeoContext);
  }
  const codes = new Set((await runtime.technicalSeoService.listIssues(technicalSeoContext)).map((issue) => issue.issueCode));
  for (const code of ['NO_TITLE', 'NO_META_DESCRIPTION', 'MULTIPLE_H1', 'NO_CANONICAL', 'NOINDEX_PAGE', 'PAGE_4XX', 'PAGE_5XX', 'HTTP_PAGE', 'MISSING_IMAGE_ALT']) assert.equal(codes.has(code), true, code);
  assert.equal(new TechnicalSeoRuleRegistry().list().some((rule) => rule.issueCode === 'BROKEN_INTERNAL_LINK'), true);
});

test('Canonical issue detection distinguishes missing, self, and external canonicals', async () => {
  const missing = await createTechnicalSeoDemoRuntime('technical-seo-canonical-missing-test');
  const missingResult = await missing.technicalSeoService.fetchProjectPage('page-no-canonical', technicalSeoContext);
  assert.equal(missingResult.snapshot.pageData.canonicalUrl, '');
  assert.equal(new CanonicalAnalysisService().analyze(missingResult.snapshot).canonicalPresent, false);
  assert.equal(missingResult.snapshot.technicalSignals.canonicalPresent, false);
  assert.equal(missingResult.issues.some((issue) => issue.issueCode === 'NO_CANONICAL'), true);

  const self = await createTechnicalSeoDemoRuntime('technical-seo-canonical-self-test');
  const selfResult = await self.technicalSeoService.fetchProjectPage('page-good', technicalSeoContext);
  assert.equal(selfResult.snapshot.technicalSignals.canonicalPresent, true);
  assert.equal(selfResult.issues.some((issue) => issue.issueCode === 'NO_CANONICAL'), false);

  const external = await createTechnicalSeoDemoRuntime('technical-seo-canonical-external-test', {
    fixtures: {
      'https://example.com/no-canonical': {
        body: '<html lang="en"><head><title>External Canonical Title</title><meta name="description" content="A deterministic description long enough for configured thresholds."><link rel="canonical" href="https://external.example/canonical"></head><body><h1>External canonical</h1></body></html>'
      }
    }
  });
  const externalResult = await external.technicalSeoService.fetchProjectPage('page-no-canonical', technicalSeoContext);
  assert.equal(externalResult.snapshot.technicalSignals.canonicalPresent, true);
  assert.equal(externalResult.issues.some((issue) => issue.issueCode === 'CANONICAL_EXTERNAL'), true);
  assert.equal(externalResult.issues.some((issue) => issue.issueCode === 'NO_CANONICAL'), false);
});

test('Crawl run foundation enforces safe limits and status transitions', async () => {
  const runtime = await createTechnicalSeoDemoRuntime('technical-seo-crawl-run-test');
  const created = await runtime.technicalSeoService.createCrawlRun({ scope: { startUrls: ['https://example.com/'], maxPages: 500, maxDepth: 3 } }, technicalSeoContext);
  assert.equal(created.crawl.scope.maxPages, 500);
  assert.deepEqual(created.crawl.scope.allowedDomains, ['example.com']);
  const completed = await runtime.technicalSeoService.completeCrawlRun(created.crawl.id, technicalSeoContext, { pagesRequested: 1, pagesFetched: 1, pagesSucceeded: 1, issuesFound: 0 });
  assert.equal(completed.crawl.status, 'completed');
  assert.equal((await runtime.repositories.domainEvents.count({ eventType: 'technical_crawl_completed' })), 1);
});

test('Issue repository dedupes open issues per snapshot and supports status changes', async () => {
  const runtime = await createTechnicalSeoDemoRuntime('technical-seo-issue-dedupe-test');
  const result = await runtime.technicalSeoService.fetchProjectPage('page-missing-alt', technicalSeoContext);
  const finding = result.issues.find((issue) => issue.issueCode === 'MISSING_IMAGE_ALT');
  await runtime.technicalSeoService.issueRepository.create({ ...finding, id: 'duplicate-issue' });
  assert.equal((await runtime.technicalSeoService.issueRepository.list({ snapshotId: result.snapshot.id, issueCode: 'MISSING_IMAGE_ALT', status: 'open' })).length, 1);
  const updated = await runtime.technicalSeoService.updateIssueStatus(finding.id, 'ignored', technicalSeoContext, { reason: 'manual' });
  assert.equal(updated.issue.status, 'ignored');
});

test('Tenant isolation blocks cross-organization reads, fetches, issue mutation, and cross-project writes', async () => {
  const runtime = await createTechnicalSeoDemoRuntime('technical-seo-tenant-test');
  const result = await runtime.technicalSeoService.fetchProjectPage('page-missing-alt', technicalSeoContext);
  await assert.rejects(() => runtime.technicalSeoService.getLatestPageAnalysis('page-missing-alt', otherTechnicalSeoContext), /not found/i);
  await assert.rejects(() => runtime.technicalSeoService.fetchProjectPage('page-missing-alt', otherTechnicalSeoContext), /not found/i);
  await assert.rejects(() => runtime.technicalSeoService.updateIssueStatus(result.issues[0].id, 'ignored', otherTechnicalSeoContext), /not found/i);
  await assert.rejects(() => runtime.technicalSeoService.getLatestPageAnalysis('page-other', technicalSeoContext), /not found/i);
});

test('Storage parity is equivalent for CSV and mock database providers', async () => {
  const csv = await createTechnicalSeoDemoRuntime('technical-seo-test-csv');
  const memory = await createTechnicalSeoDemoRuntime('technical-seo-test-memory', { provider: 'mock-database' });
  await csv.technicalSeoService.fetchProjectPage('page-missing-meta', technicalSeoContext);
  await memory.technicalSeoService.fetchProjectPage('page-missing-meta', technicalSeoContext);
  const left = await csv.technicalSeoService.getProjectTechnicalSummary(technicalSeoContext);
  const right = await memory.technicalSeoService.getProjectTechnicalSummary(technicalSeoContext);
  assert.equal(left.pagesAnalyzed, right.pagesAnalyzed);
  assert.deepEqual((await csv.technicalSeoService.listIssues(technicalSeoContext)).map((i) => i.issueCode).sort(), (await memory.technicalSeoService.listIssues(technicalSeoContext)).map((i) => i.issueCode).sort());
});

test('Technical page fetch processor completes a job once without duplicate execution', async () => {
  const runtime = await createTechnicalSeoDemoRuntime('technical-seo-job-test');
  const processor = new TechnicalPageFetchProcessor({ technicalSeoService: runtime.technicalSeoService });
  const dispatch = new JobDispatchService({ jobService: runtime.jobService, processorRegistry: new JobProcessorRegistry({ processors: [processor] }) });
  const created = await runtime.jobService.createJob({ id: 'tech-job-test', jobType: 'technical_page_fetch', jobName: 'Fetch', payload: { projectPageId: 'page-good' }, ownership: { ownerType: 'project', ownerId: technicalSeoContext.projectId }, idempotencyKey: 'tech-job-test' }, technicalSeoContext);
  const first = await dispatch.dispatch(created.job.id, 'worker', technicalSeoContext);
  const second = await dispatch.dispatch(created.job.id, 'worker', technicalSeoContext);
  assert.equal(first.success, true);
  assert.equal(first.job.status, 'completed');
  assert.equal(second.reason, 'terminal_job');
  assert.equal((await runtime.repositories.technicalPageSnapshots.count({ projectId: technicalSeoContext.projectId })), 1);
});

test('Analytics and empty data behavior return zeroed technical SEO read models', async () => {
  const runtime = await createTechnicalSeoDemoRuntime('technical-seo-analytics-test');
  const analytics = new AnalyticsAggregationService({ repositories: { technicalPageSnapshots: runtime.repositories.technicalPageSnapshots, technicalSeoIssues: runtime.repositories.technicalSeoIssues } });
  const empty = await runtime.technicalSeoService.getProjectTechnicalSummary(technicalSeoContext);
  assert.equal(empty.pagesAnalyzed, 0);
  assert.equal(empty.openIssues, 0);
  await runtime.technicalSeoService.fetchProjectPage('page-missing-title', technicalSeoContext);
  const summary = await analytics.getTechnicalSeoSummary(technicalSeoContext);
  assert.equal(summary.pagesAnalyzed, 1);
  assert.equal(summary.missingTitles, 1);
});

test('Technical SEO core has no browser, Cheerio, HTTP client, MongoDB, or live network dependency', async () => {
  const files = ['src/services/technical-seo-service.js', 'src/technical-seo/html-parser.js', 'src/technical-seo/rules.js', 'src/technical-seo/analysis-services.js'];
  const content = (await Promise.all(files.map((file) => readFile(file, 'utf8')))).join('\n');
  for (const forbidden of ['cheerio', 'axios', 'puppeteer', 'playwright', 'selenium', 'mongodb']) assert.equal(content.includes(forbidden), false, forbidden);
});
