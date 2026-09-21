import { JobProcessor } from './job-processor.js';

export class OpportunityScanJobProcessor extends JobProcessor {
  constructor({ opportunityService } = {}) {
    super({ processorName: 'opportunity-scan-processor', supportedJobTypes: ['opportunity_scan', 'opportunity_refresh', 'opportunity_staleness_check'] });
    this.opportunityService = opportunityService;
  }
  async process(job) {
    const result = await this.opportunityService.scanSources(job.payload?.sources || [], { organizationId: job.organizationId, projectId: job.projectId, userId: job.createdByUserId, system: true }, job.payload?.options || {});
    return { success: true, resultSummary: `opportunity scan created ${result.stats.opportunitiesCreated}` };
  }
}
