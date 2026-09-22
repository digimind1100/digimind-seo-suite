export class AiIntelligenceJobProcessor {
  constructor({ aiIntelligenceService }) {
    this.processorName = 'ai-intelligence-processor';
    this.jobType = 'ai_intelligence_generate';
    this.aiIntelligenceService = aiIntelligenceService;
  }
  canProcess(job) {
    return job.jobType === this.jobType || ['ai_strategy_explain', 'ai_project_brief_generate', 'ai_evidence_gap_analyze'].includes(job.jobType);
  }
  async process(job) {
    const context = {
      organizationId: job.organizationId,
      projectId: job.projectId,
      userId: job.createdByUserId || job.payload?.requestedBy || 'system',
      role: 'owner',
      permissions: ['run_ai_analysis', 'view_ai_insights', 'review_ai_insights', 'view_ai_usage']
    };
    const input = {
      id: job.payload?.requestId,
      capability: job.payload?.capability || capabilityForJob(job.jobType),
      questionOrInstruction: job.payload?.questionOrInstruction || '',
      targetReferences: job.payload?.targetReferences || [],
      providerPreference: 'mock'
    };
    const result = await this.aiIntelligenceService.requestInsight(input, context, job.payload?.contextInput || {});
    return { success: true, requestId: result.request.id, resultId: result.result?.id || null };
  }
}

function capabilityForJob(jobType) {
  if (jobType === 'ai_strategy_explain') return 'strategy_explanation';
  if (jobType === 'ai_project_brief_generate') return 'project_seo_brief';
  if (jobType === 'ai_evidence_gap_analyze') return 'evidence_gap_analysis';
  return 'opportunity_synthesis';
}
