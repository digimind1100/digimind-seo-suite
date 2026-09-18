import { JobProcessor } from './job-processor.js';

export class TechnicalPageFetchProcessor extends JobProcessor {
  constructor({ technicalSeoService } = {}) {
    super({ processorName: 'technical-page-fetch', supportedJobTypes: ['technical_page_fetch', 'technical_crawl_run'] });
    this.technicalSeoService = technicalSeoService;
    this.processed = new Set();
  }

  async process(job, context = {}) {
    if (this.processed.has(job.id)) return { success: true, resultSummary: 'duplicate execution skipped' };
    this.processed.add(job.id);
    const pageId = job.payload?.projectPageId || job.payload?.pageId;
    if (!pageId) return { success: false, failure: { code: 'MISSING_PAGE_ID', message: 'Technical page fetch job requires projectPageId.', retryable: false, reason: 'validation' } };
    const result = await this.technicalSeoService.fetchProjectPage(pageId, { ...context, organizationId: job.organizationId, projectId: job.projectId, userId: job.createdByUserId || context.userId || '', system: context.system === true }, { crawlRunId: job.runId || job.payload?.crawlRunId || '' });
    return { success: true, resultSummary: `snapshot ${result.snapshot.id} created`, snapshotId: result.snapshot.id, issueCount: result.issues.length };
  }
}
