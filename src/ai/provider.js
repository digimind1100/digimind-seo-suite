export class AiProviderRegistry {
  constructor({ providers = [] } = {}) {
    this.providers = new Map();
    providers.forEach((provider) => this.register(provider));
  }
  register(provider) {
    if (!provider?.providerName) throw new Error('ai_provider_invalid');
    this.providers.set(provider.providerName, provider);
    return provider;
  }
  list() {
    return [...this.providers.values()];
  }
  resolve(providerName = 'mock', requiredCapabilities = []) {
    const provider = this.providers.get(providerName);
    if (!provider) throw new Error(`ai_provider_unavailable: ${providerName}`);
    if (!provider.isAvailable()) throw new Error(`ai_provider_unavailable: ${providerName}`);
    const capabilities = provider.capabilities();
    const missing = requiredCapabilities.filter((capability) => !capabilities.includes(capability));
    if (missing.length) throw new Error(`ai_provider_capability_mismatch: ${missing.join(',')}`);
    return provider;
  }
}

export class MockAiProvider {
  constructor({ fixture = 'success' } = {}) {
    this.providerName = 'mock';
    this.fixture = fixture;
    this.externalNetworkCalls = 0;
    this.paidAiCalls = 0;
    this.credentialsRequired = false;
    this.invocations = 0;
  }
  isAvailable() { return true; }
  capabilities() { return ['structured_response', 'deterministic', 'no_credentials']; }
  validateRequest(request) {
    if (!request?.capability) throw new Error('ai_capability_not_found');
    return true;
  }
  async generateStructuredResponse({ request, contextPackage }) {
    this.invocations += 1;
    this.validateRequest(request);
    if (this.fixture === 'provider_failure') throw this.normalizeError(new Error('mock provider failure'));
    if (this.fixture === 'rate_limit') {
      const error = new Error('mock provider rate limited');
      error.code = 'ai_provider_rate_limited';
      throw this.normalizeError(error);
    }
    if (this.fixture === 'malformed') return { provider: this.providerName, modelReference: 'mock-deterministic-v1', content: '{not-json' };
    const evidence = contextPackage.evidenceReferences || [];
    const first = evidence[0];
    const second = evidence[1] || first;
    const invalidReference = { referenceId: 'fabricated-evidence-id', organizationId: contextPackage.organizationId, projectId: contextPackage.projectId };
    const useInvalid = this.fixture === 'invalid_evidence_reference';
    const partial = this.fixture === 'partial_grounding';
    const insufficient = this.fixture === 'insufficient_context' || evidence.length === 0;
    const cited = useInvalid ? invalidReference : first;
    return {
      provider: this.providerName,
      modelReference: 'mock-deterministic-v1',
      content: {
        summary: insufficient ? 'Supplied context is insufficient for grounded AI reasoning.' : `Deterministic ${request.capability} response over ${evidence.length} evidence references.`,
        observations: insufficient ? [] : [
          statement('observation', `Evidence ${cited.referenceId} is present in the supplied context.`, [cited.referenceId]),
          ...(partial ? [statement('observation', 'This observation intentionally lacks evidence for partial grounding.', [])] : [])
        ],
        inferences: insufficient ? [] : [statement('inference', 'The supplied observations indicate an advisory trade-off, not a measured causal effect.', first ? [first.referenceId] : [])],
        recommendations: insufficient
          ? (request.capability === 'evidence_gap_analysis' ? [statement('recommendation', 'Suggestion: add missing project evidence before relying on stronger advisory reasoning.', [])] : [])
          : [statement('recommendation', 'Review the advisory reasoning with a human before any operational decision.', second ? [second.referenceId] : [])],
        unknowns: [...(contextPackage.knownUnknowns || []), ...(insufficient ? ['More project evidence is required.'] : [])],
        conflicts: contextPackage.conflicts || [],
        evidenceReferences: evidence.map((item) => item.referenceId),
        groundingStatus: insufficient ? 'insufficient_context' : 'grounded',
        usage: this.normalizeUsage({ inputUnits: JSON.stringify(contextPackage).length, outputUnits: 600 }),
        metadata: { fixture: this.fixture, causalAttribution: 'not_established', confidencePercentages: 0 }
      }
    };
  }
  normalizeUsage(usage = {}) {
    return {
      inputUnits: Number(usage.inputUnits || 0),
      outputUnits: Number(usage.outputUnits || 0),
      estimatedCost: 0,
      actualCost: 0,
      currency: 'USD',
      providerCallMade: false,
      networkCalls: this.externalNetworkCalls,
      paidAiCalls: this.paidAiCalls
    };
  }
  normalizeError(error) {
    const normalized = new Error(error.code || (error.message.includes('rate') ? 'ai_provider_rate_limited' : 'ai_provider_unavailable'));
    normalized.cause = error;
    normalized.retryable = normalized.message === 'ai_provider_rate_limited';
    return normalized;
  }
}

function statement(type, text, evidenceReferenceIds) {
  return { type, text, evidenceReferenceIds };
}
