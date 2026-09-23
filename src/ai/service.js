import { createAiIntelligenceRequest, createAiIntelligenceResult, createAiReviewRecord, createAiUsageRecord, stableFingerprint, transitionAiRequest } from '../models/ai-intelligence.js';
import { AiBudgetPolicy, AiCapabilityRegistry, aiConfig, AiModelPolicyRegistry, AiPromptRegistry } from './definitions.js';
import { AiContextBuilderService } from './context.js';
import { AiGroundingValidationService, AiStructuredOutputValidator } from './grounding.js';
import { AiProviderRegistry, MockAiProvider } from './provider.js';

export class AiIntelligenceService {
  constructor({
    repositories,
    capabilityRegistry = new AiCapabilityRegistry(),
    promptRegistry = new AiPromptRegistry(),
    modelPolicyRegistry = new AiModelPolicyRegistry(),
    providerRegistry = new AiProviderRegistry({ providers: [new MockAiProvider()] }),
    contextBuilder = new AiContextBuilderService(),
    outputValidator = new AiStructuredOutputValidator(),
    groundingValidator = new AiGroundingValidationService(),
    budgetPolicy = new AiBudgetPolicy(),
    auditService = null,
    config = aiConfig
  } = {}) {
    this.repositories = repositories;
    this.capabilityRegistry = capabilityRegistry;
    this.promptRegistry = promptRegistry;
    this.modelPolicyRegistry = modelPolicyRegistry;
    this.providerRegistry = providerRegistry;
    this.contextBuilder = contextBuilder;
    this.outputValidator = outputValidator;
    this.groundingValidator = groundingValidator;
    this.budgetPolicy = budgetPolicy;
    this.auditService = auditService;
    this.config = config;
  }

  async requestInsight(input, tenantContext, contextInput = {}) {
    this.authorize(tenantContext, 'run_ai_analysis');
    const capability = this.capabilityRegistry.resolve(input.capability, input.capabilityVersion || 'v1');
    if (capability.externalKnowledgeAllowed) throw new Error('ai_policy_violation: external knowledge disabled in foundation');
    if (String(input.questionOrInstruction || '').length > this.config.requestLimits.maxQuestionLength) throw new Error('ai_context_limit_exceeded: question too long');
    if ((input.targetReferences || []).length > this.config.requestLimits.maxTargetReferences) throw new Error('ai_context_limit_exceeded: too many target references');
    const request = createAiIntelligenceRequest({
      ...input,
      organizationId: tenantContext.organizationId,
      projectId: tenantContext.projectId,
      requestedBy: tenantContext.userId
    });
    const ready = transitionAiRequest(request, 'validating');
    await this.repositories.requestRepository.create(ready);
    await this.audit('ai_request_created', ready, tenantContext);
    return this.generate(ready.id, tenantContext, { capability, ...contextInput });
  }

  async generate(requestId, tenantContext, contextInput = {}) {
    this.authorize(tenantContext, 'run_ai_analysis');
    const existing = await this.repositories.requestRepository.findById(requestId);
    if (!existing || existing.organizationId !== tenantContext.organizationId || existing.projectId !== tenantContext.projectId) throw new Error('ai_request_not_found');
    if (existing.status === 'cancelled') throw new Error('ai_request_cancelled');
    if (existing.status === 'completed') return { request: existing, result: await this.repositories.resultRepository.findByRequestId(existing.id), reused: true };
    const capability = contextInput.capability || this.capabilityRegistry.resolve(existing.capability, existing.capabilityVersion);
    const prompt = this.promptRegistry.resolve(capability.id, capability.version);
    const modelPolicy = this.modelPolicyRegistry.resolve(capability.id, capability.version);
    const contextPackage = this.contextBuilder.build({ request: existing, capability, tenantContext, ...contextInput });
    const fingerprint = this.requestFingerprint(existing, contextPackage, prompt, modelPolicy);
    const reusable = await this.repositories.resultRepository.findReusable({
      organizationId: tenantContext.organizationId,
      projectId: tenantContext.projectId,
      requestFingerprint: fingerprint
    });
    if (this.config.reuse.enabled && reusable) {
      const completed = await this.repositories.requestRepository.update(existing.id, transitionAiRequest({ ...existing, status: 'running' }, 'completed', { requestFingerprint: fingerprint }));
      return { request: completed, result: reusable, reused: true };
    }
    const inputUnits = JSON.stringify(contextPackage).length;
    const budget = this.budgetPolicy.evaluate({ inputUnits, outputUnits: modelPolicy.maxOutput, estimatedCost: estimatedCostForPolicy({ inputUnits, outputUnits: modelPolicy.maxOutput, modelPolicy }) });
    if (!budget.allowed) {
      const blocked = await this.repositories.requestRepository.update(existing.id, transitionAiRequest(existing, 'blocked', { requestFingerprint: fingerprint, metadata: { ...existing.metadata, budget } }));
      await this.audit('ai_budget_blocked', blocked, tenantContext);
      return { request: blocked, result: null, blocked: true, budget };
    }
    const ready = transitionAiRequest(existing, 'ready', { requestFingerprint: fingerprint });
    const running = await this.repositories.requestRepository.update(existing.id, transitionAiRequest(ready, 'running'));
    await this.audit('ai_generation_started', running, tenantContext);
    const provider = this.providerRegistry.resolve(existing.providerPreference || modelPolicy.preferredProvider, capability.providerCapabilities);
    let providerResponse;
    try {
      if (provider.providerName !== 'mock') await this.audit('ai_real_provider_call_started', running, tenantContext);
      providerResponse = await provider.generateStructuredResponse({ request: running, contextPackage, prompt, modelPolicy });
      if (provider.providerName !== 'mock') await this.audit('ai_real_provider_call_completed', running, tenantContext);
    } catch (error) {
      const failed = await this.repositories.requestRepository.update(running.id, transitionAiRequest(running, 'failed', { metadata: { ...running.metadata, error: error.message, retryable: error.retryable === true } }));
      await this.audit(provider.providerName !== 'mock' ? realProviderAuditAction(error.message) : 'ai_generation_failed', failed, tenantContext);
      throw error;
    }
    if (typeof providerResponse.content === 'string') {
      try { providerResponse.content = JSON.parse(providerResponse.content); } catch {
        await this.recordRejectedUsage({ request: running, providerResponse, provider, capability, reason: 'ai_invalid_structured_output' });
        throw await this.failRequest(running, tenantContext, 'ai_invalid_structured_output');
      }
    }
    try {
      this.outputValidator.validate(providerResponse.content);
    } catch (error) {
      await this.recordRejectedUsage({ request: running, providerResponse, provider, capability, reason: error.message });
      throw await this.failRequest(running, tenantContext, error.message);
    }
    const grounding = this.groundingValidator.validate(providerResponse.content, contextPackage);
    if (['invalid_references', 'unsupported'].includes(grounding.status)) {
      await this.audit('ai_grounding_failed', running, tenantContext);
      await this.recordRejectedUsage({ request: running, providerResponse, provider, capability, reason: grounding.status, invalidReferences: grounding.invalidReferences });
      throw await this.failRequest(running, tenantContext, grounding.status === 'invalid_references' ? 'ai_invalid_evidence_reference' : 'ai_grounding_failed');
    }
    const result = createAiIntelligenceResult({
      organizationId: running.organizationId,
      projectId: running.projectId,
      requestId: running.id,
      capability: capability.id,
      capabilityVersion: capability.version,
      provider: provider.providerName,
      modelReference: providerResponse.modelReference,
      promptTemplateId: prompt.templateId,
      promptVersion: prompt.version,
      modelPolicyVersion: modelPolicy.version,
      contextFingerprint: contextPackage.contextFingerprint,
      summary: providerResponse.content.summary,
      observations: providerResponse.content.observations,
      inferences: providerResponse.content.inferences,
      recommendations: providerResponse.content.recommendations,
      unknowns: providerResponse.content.unknowns,
      conflicts: providerResponse.content.conflicts,
      evidenceReferences: contextPackage.evidenceReferences.map((item) => item.referenceId),
      groundingStatus: grounding.status,
      usage: providerResponse.content.usage,
      freshness: deriveFreshness(contextPackage),
      metadata: { requestFingerprint: fingerprint, grounding, humanReviewRequired: capability.humanReviewRequired, providerTelemetry: providerResponse.metadata || {}, pricingPolicyVersion: providerResponse.content.usage?.metadata?.pricingPolicyVersion || providerResponse.content.usage?.pricingPolicyVersion || null }
    });
    const saved = await this.repositories.resultRepository.create(result);
    const usage = createAiUsageRecord({
      requestId: running.id,
      organizationId: running.organizationId,
      projectId: running.projectId,
      provider: result.provider,
      modelReference: result.modelReference,
      capability: result.capability,
      ...providerResponse.content.usage
    });
    await this.repositories.usageRepository.create(usage);
    const completed = await this.repositories.requestRepository.update(running.id, transitionAiRequest(running, 'completed'));
    await this.audit('ai_generation_completed', completed, tenantContext);
    return { request: completed, result: saved, usage, reused: false, providerCalls: provider.invocations };
  }

  async review(resultId, tenantContext, input = {}) {
    this.authorize(tenantContext, 'review_ai_insights');
    const result = await this.repositories.resultRepository.findById(resultId);
    if (!result || result.organizationId !== tenantContext.organizationId || result.projectId !== tenantContext.projectId) throw new Error('ai_result_not_found');
    const review = createAiReviewRecord({
      organizationId: result.organizationId,
      projectId: result.projectId,
      resultId: result.id,
      requestId: result.requestId,
      decision: input.decision || 'reviewed',
      actorUserId: tenantContext.userId,
      reason: input.reason,
      originalAiResult: result,
      metadata: { executionApprovalsCreated: 0, automaticTasks: 0, automaticExecutions: 0 }
    });
    const saved = await this.repositories.reviewRepository.create(review);
    await this.audit(saved.decision === 'dismissed' ? 'ai_insight_dismissed' : 'ai_insight_reviewed', result, tenantContext);
    return { review: saved, executionApprovalsCreated: 0, automaticTasks: 0, automaticExecutions: 0 };
  }

  async listResults(tenantContext, filters = {}) {
    this.authorize(tenantContext, 'view_ai_insights');
    return this.repositories.resultRepository.list({ ...filters, organizationId: tenantContext.organizationId, projectId: tenantContext.projectId });
  }

  async usage(tenantContext, filters = {}) {
    this.authorize(tenantContext, 'view_ai_usage');
    const records = await this.repositories.usageRepository.list({ ...filters, organizationId: tenantContext.organizationId, projectId: tenantContext.projectId });
    return {
      aiRequests: records.length,
      usageByProject: { [tenantContext.projectId]: records.length },
      estimatedCost: records.reduce((sum, item) => sum + Number(item.estimatedCost || 0), 0),
      actualCostWhenKnown: records.filter((item) => item.actualCost !== null).reduce((sum, item) => sum + Number(item.actualCost || 0), 0),
      records
    };
  }

  requestFingerprint(request, contextPackage, prompt, modelPolicy) {
    return stableFingerprint({
      capability: request.capability,
      capabilityVersion: request.capabilityVersion,
      projectId: request.projectId,
      targetReferences: request.targetReferences,
      contextFingerprint: contextPackage.contextFingerprint,
      promptVersion: prompt.version,
      modelPolicyVersion: modelPolicy.version
    });
  }

  async failRequest(request, tenantContext, reason) {
    const failed = await this.repositories.requestRepository.update(request.id, transitionAiRequest(request, 'failed', { metadata: { ...request.metadata, error: reason } }));
    await this.audit('ai_generation_failed', failed, tenantContext);
    const error = new Error(reason);
    error.request = failed;
    return error;
  }

  async recordRejectedUsage({ request, providerResponse, provider, capability, reason, invalidReferences = [] }) {
    const usage = providerResponse?.content?.usage || providerResponse?.usage || null;
    if (!usage || usage.providerCallMade !== true) return null;
    return this.repositories.usageRepository.create(createAiUsageRecord({
      requestId: request.id,
      organizationId: request.organizationId,
      projectId: request.projectId,
      provider: provider.providerName,
      modelReference: providerResponse.modelReference || usage.metadata?.actualModel || '',
      capability: capability.id,
      ...usage,
      metadata: { ...(usage.metadata || {}), rejectedOutput: true, rejectionReason: reason, ...(invalidReferences.length > 0 ? { invalidReferences } : {}) }
    }));
  }

  authorize(tenantContext, permission) {
    if (!tenantContext?.organizationId || !tenantContext?.projectId || !tenantContext?.userId) throw new Error('ai_policy_violation: tenant context required');
    const permissions = tenantContext.permissions || [];
    const role = tenantContext.role || '';
    const roleAllowed = ['owner', 'admin', 'manager', 'editor'].includes(role) && permission !== 'manage_ai_policy';
    if (!permissions.includes(permission) && !roleAllowed) throw new Error('permission_denied');
    return true;
  }

  async audit(action, entity, tenantContext) {
    if (!this.auditService?.record) return null;
    return this.auditService.record({
      organizationId: tenantContext.organizationId,
      projectId: tenantContext.projectId,
      actorUserId: tenantContext.userId,
      action,
      category: 'ai_intelligence',
      targetType: 'ai_intelligence',
      targetId: entity.id,
      outcome: action.includes('failed') || action.includes('blocked') ? 'failure' : 'success',
      summary: action,
      metadata: {
        capability: entity.capability,
        capabilityVersion: entity.capabilityVersion,
        requestFingerprint: entity.requestFingerprint,
        status: entity.status
      }
    });
  }
}

function deriveFreshness(contextPackage) {
  const states = new Set((contextPackage.evidenceReferences || []).map((item) => item.freshness));
  if (states.has('stale')) return 'stale';
  if (states.has('aging')) return 'aging';
  if (states.has('unknown') || states.size === 0) return 'unknown';
  return 'current';
}

function estimatedCostForPolicy({ inputUnits = 0, outputUnits = 0, modelPolicy } = {}) {
  const pricing = modelPolicy?.metadata?.pricingPolicy;
  if (!pricing) return 0;
  const input = (Number(inputUnits) / 1_000_000) * Number(pricing.inputRatePerMillion || 0);
  const output = (Number(outputUnits) / 1_000_000) * Number(pricing.outputRatePerMillion || 0);
  return Number((input + output).toFixed(8));
}

function realProviderAuditAction(reason) {
  if (reason === 'ai_provider_rate_limited') return 'ai_real_provider_rate_limited';
  if (reason === 'ai_provider_timeout') return 'ai_real_provider_timeout';
  return 'ai_real_provider_call_failed';
}

