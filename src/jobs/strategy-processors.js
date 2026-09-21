import { JobProcessor } from './job-processor.js';

export class StrategyGenerationJobProcessor extends JobProcessor {
  constructor({ strategyService } = {}) {
    super({ processorName: 'strategy-generation-processor', supportedJobTypes: ['strategy_generate', 'strategy_refresh', 'strategy_expiry_check'] });
    this.strategyService = strategyService;
  }
  async process(job) {
    const result = await this.strategyService.generate({ organizationId: job.organizationId, projectId: job.projectId, userId: job.createdByUserId, system: true }, job.payload || {});
    return { success: true, resultSummary: `strategy recommendations ${result.recommendations.length}`, duplicateEquivalentPlan: result.duplicateEquivalentPlan, automaticTasks: 0, networkCalls: 0 };
  }
}
