import { createAiContextPackage, createAiEvidenceReference, stableFingerprint } from '../models/ai-intelligence.js';
import { aiConfig } from './definitions.js';

const SECRET_FIELD_PATTERN = /(api[_-]?key|token|cookie|password|hash|credential|connection|string|secret|session)/i;
const UNTRUSTED_TYPES = new Set(['crawled_page_text', 'imported_external_content', 'serp_snippet', 'prospect_website_content', 'external_text']);

export class AiContextSanitizer {
  sanitize(value) {
    if (Array.isArray(value)) return value.map((item) => this.sanitize(item));
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !SECRET_FIELD_PATTERN.test(key))
      .map(([key, item]) => [key, this.sanitize(item)]));
  }
  sanitizeEvidence(reference) {
    const sanitized = this.sanitize(reference);
    const trustClassification = UNTRUSTED_TYPES.has(sanitized.evidenceType) || sanitized.trustClassification === 'untrusted_external_content'
      ? 'untrusted_external_content'
      : sanitized.trustClassification || 'trusted_application_context';
    return {
      ...sanitized,
      trustClassification,
      summary: trustClassification === 'untrusted_external_content'
        ? `[UNTRUSTED_EXTERNAL_CONTENT_DATA_START] ${String(sanitized.summary || '').slice(0, aiConfig.contextLimits.maxSourceTextLength)} [UNTRUSTED_EXTERNAL_CONTENT_DATA_END]`
        : String(sanitized.summary || '').slice(0, aiConfig.contextLimits.maxSourceTextLength)
    };
  }
}

export class AiContextBuilderService {
  constructor({ config = aiConfig, sanitizer = new AiContextSanitizer() } = {}) {
    this.config = config;
    this.sanitizer = sanitizer;
  }
  build({ request, capability, tenantContext, evidence = [], goals = [], opportunities = [], strategy = [], constraints = [], knownUnknowns = [], conflicts = [], projectContext = {} }) {
    if (!tenantContext?.organizationId || !tenantContext?.projectId) throw new Error('ai_policy_violation: tenant context required');
    const limits = this.config.contextLimits;
    const omittedBecauseOfBounds = [];
    const slice = (items, limit, label) => {
      const scoped = items.filter((item) => item.organizationId === tenantContext.organizationId && item.projectId === tenantContext.projectId);
      if (items.length !== scoped.length) omittedBecauseOfBounds.push(`cross_scope_${label}_excluded`);
      if (scoped.length > limit) omittedBecauseOfBounds.push(label);
      return scoped.slice(0, limit);
    };
    const evidenceReferences = slice(evidence, limits.maxEvidenceReferences, 'evidenceReferences')
      .map((item) => this.sanitizer.sanitizeEvidence(createAiEvidenceReference(item)));
    const packageDraft = {
      organizationId: tenantContext.organizationId,
      projectId: tenantContext.projectId,
      capability: capability.id,
      capabilityVersion: capability.version,
      projectContext: this.sanitizer.sanitize(projectContext),
      goalReferences: slice(goals, limits.maxGoals, 'goalReferences'),
      opportunityReferences: slice(opportunities, limits.maxOpportunities, 'opportunityReferences'),
      strategyReferences: slice(strategy, limits.maxStrategyRecommendations, 'strategyReferences'),
      evidenceReferences,
      constraints: slice(constraints, limits.maxConstraints, 'constraints'),
      knownUnknowns: knownUnknowns.map(String),
      conflicts: conflicts.map(String),
      contextCompleteness: omittedBecauseOfBounds.length > 0 ? 'partial' : 'complete',
      omittedBecauseOfBounds,
      contextPolicyVersion: request.contextPolicy?.version || 'v1',
      generatedAt: new Date().toISOString()
    };
    packageDraft.contextFingerprint = stableFingerprint({
      organizationId: packageDraft.organizationId,
      projectId: packageDraft.projectId,
      capability: packageDraft.capability,
      evidenceReferences: evidenceReferences.map(({ referenceId, freshness, summary }) => ({ referenceId, freshness, summary })),
      goals: packageDraft.goalReferences.map((item) => item.id || item.referenceId),
      opportunities: packageDraft.opportunityReferences.map((item) => item.id || item.referenceId),
      strategy: packageDraft.strategyReferences.map((item) => item.id || item.referenceId),
      knownUnknowns: packageDraft.knownUnknowns,
      conflicts: packageDraft.conflicts
    });
    return createAiContextPackage(packageDraft);
  }
}
