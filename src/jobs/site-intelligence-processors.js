import { JobProcessor } from './job-processor.js';

export class SiteDiscoveryJobProcessor extends JobProcessor {
  constructor({ siteIntelligenceService } = {}) {
    super({ processorName: 'site-discovery-processor', supportedJobTypes: ['site_discovery'] });
    this.siteIntelligenceService = siteIntelligenceService;
  }
  async process(job) {
    const result = await this.siteIntelligenceService.runDiscovery(job.payload || {}, jobContext(job));
    return { success: true, resultSummary: `site discovery ${result.run.status}` };
  }
}

export class SitemapProcessJobProcessor extends JobProcessor {
  constructor({ siteIntelligenceService } = {}) {
    super({ processorName: 'sitemap-process-processor', supportedJobTypes: ['sitemap_process'] });
    this.siteIntelligenceService = siteIntelligenceService;
  }
  async process(job) {
    const result = await this.siteIntelligenceService.runDiscovery({ sitemapUrls: job.payload?.sitemapUrls || [], sitemapContentByUrl: job.payload?.sitemapContentByUrl || {}, limits: job.payload?.limits || {} }, jobContext(job));
    return { success: true, resultSummary: `sitemap process ${result.run.status}` };
  }
}

export class RobotsFetchJobProcessor extends JobProcessor {
  constructor({ siteIntelligenceService } = {}) {
    super({ processorName: 'robots-fetch-processor', supportedJobTypes: ['robots_fetch'] });
    this.siteIntelligenceService = siteIntelligenceService;
  }
  async process(job) {
    const result = await this.siteIntelligenceService.recordRobots(job.payload || {}, jobContext(job));
    return { success: true, resultSummary: `robots snapshot ${result.snapshot.id}` };
  }
}

export class SiteCrawlJobProcessor extends JobProcessor {
  constructor({ siteIntelligenceService } = {}) {
    super({ processorName: 'site-crawl-processor', supportedJobTypes: ['site_crawl'] });
    this.siteIntelligenceService = siteIntelligenceService;
  }
  async process(job) {
    const result = await this.siteIntelligenceService.runCrawl(job.payload || {}, jobContext(job));
    return { success: true, resultSummary: `site crawl ${result.crawlRun.status}` };
  }
}

function jobContext(job) {
  return { organizationId: job.organizationId, projectId: job.projectId, userId: job.createdByUserId, system: true };
}
