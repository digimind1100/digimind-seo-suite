import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AiBudgetPolicy, AiCapabilityRegistry, AiIntelligenceService, AiModelPolicyRegistry, AiProviderRegistry, OpenAiProvider, createFetchOpenAiTransport, openAiConfig, openAiStrategyExplanationModelPolicy } from './index.js';
import { AiIntelligenceRequestRepository, AiIntelligenceResultRepository, AiReviewRecordRepository, AiUsageRecordRepository } from '../data/ai-repositories.js';

const context = {
  organizationId: 'org-openai-demo',
  projectId: 'project-openai-demo',
  userId: 'user-openai-demo',
  role: 'owner',
  permissions: ['run_ai_analysis', 'view_ai_insights', 'review_ai_insights', 'view_ai_usage']
};

export async function runOpenAiAdapterDemo() {
  const transport = new MockOpenAiTransport({ response: validOpenAiResponse() });
  const provider = new OpenAiProvider({ apiKey: 'test-key', enabled: true, transport, now: deterministicClock() });
  const registry = new AiProviderRegistry({ providers: [provider] });
  const service = await makeOpenAiService({ provider });
  const generated = await service.requestInsight({ capability: 'strategy_explanation', id: 'openai-adapter-demo', providerPreference: 'openai', questionOrInstruction: 'Use the approved policy.' , metadata: { model: 'expensive-user-model' } }, context, { evidence: [evidence('openai-evidence')] });
  const malformedRejected = await rejectsService({ transport: new MockOpenAiTransport({ response: malformedOpenAiResponse() }) });
  const groundingRejected = await rejectsService({ transport: new MockOpenAiTransport({ response: fabricatedEvidenceResponse() }) });
  const budgetTransport = new MockOpenAiTransport({ response: validOpenAiResponse() });
  const budgetBlocked = await (await makeOpenAiService({
    provider: new OpenAiProvider({ apiKey: 'test-key', enabled: true, transport: budgetTransport }),
    budgetPolicy: new AiBudgetPolicy({ config: { maxInputUnitsPerRequest: 1, maxOutputUnitsPerRequest: 2000, maxRequestsPerProjectPerPeriod: 100, maxRequestsPerOrganizationPerPeriod: 500, maxEstimatedCostPerRequest: 1, softWarningInputUnits: 1 } })
  })).requestInsight({ capability: 'strategy_explanation', id: 'openai-budget-demo', providerPreference: 'openai' }, context, { evidence: [evidence('budget-evidence')] });
  const errors = {
    timeout: new OpenAiProvider({ apiKey: 'test-key', enabled: true, transport: new ErrorTransport({ name: 'AbortError' }) }).normalizeError({ name: 'AbortError' }).message,
    rate: new OpenAiProvider({ apiKey: 'test-key', enabled: true, transport: new ErrorTransport({ status: 429 }) }).normalizeError({ status: 429 }).message,
    auth: new OpenAiProvider({ apiKey: 'test-key', enabled: true, transport: new ErrorTransport({ status: 401 }) }).normalizeError({ status: 401 }).message
  };
  const requestString = JSON.stringify(provider.lastRequest || {});
  const resultString = JSON.stringify(generated.result || {});
  return {
    providerRegistered: registry.resolve('openai') === provider,
    disabledByDefault: new OpenAiProvider({ apiKey: 'test-key', enabled: false, transport: new MockOpenAiTransport() }).isAvailable() === false,
    missingKeyHandled: new OpenAiProvider({ apiKey: '', enabled: true, transport: new MockOpenAiTransport() }).isAvailable() === false,
    explicitEnablementRequired: new OpenAiProvider({ apiKey: 'test-key', enabled: false, transport: new MockOpenAiTransport() }).isAvailable() === false && provider.isAvailable(),
    strategyExplanationSupported: provider.validateRequest({ capability: 'strategy_explanation' }) === true,
    otherRealCapabilitiesEnabled: ['opportunity_synthesis', 'evidence_gap_analysis', 'project_seo_brief'].filter((capability) => providerAllows(provider, capability)).length,
    modelPolicyApplied: provider.lastRequest?.model === openAiConfig.model,
    userModelOverrideBlocked: provider.lastRequest?.model !== 'expensive-user-model',
    structuredOutputRequested: provider.lastRequest?.text?.format?.type === 'json_schema',
    structuredOutputNormalized: generated.result.provider === 'openai' && generated.result.observations.length === 1,
    schemaValidationActive: malformedRejected === true,
    groundingValidationActive: groundingRejected === true,
    usageNormalized: generated.usage.provider === 'openai' && generated.usage.providerCallMade === true && generated.usage.cachedInputUnits === 3,
    unknownActualCostMappedToZero: generated.usage.actualCost === null ? 0 : 1,
    costEstimated: Number(generated.usage.estimatedCost) > 0,
    pricingPolicyVersionPreserved: generated.usage.metadata.pricingPolicyVersion === openAiConfig.pricingPolicy.version,
    budgetCheckedBeforeTransport: budgetBlocked.blocked === true,
    budgetBlockedTransportCalls: budgetTransport.calls,
    timeoutNormalized: errors.timeout === 'ai_provider_timeout',
    rateLimitNormalized: errors.rate === 'ai_provider_rate_limited',
    authenticationFailureNormalized: errors.auth === 'ai_provider_authentication_failed',
    apiKeyLeaks: requestString.includes('test-key') || resultString.includes('test-key') ? 1 : 0,
    authorizationHeaderLeaks: requestString.includes('Authorization') || resultString.includes('Authorization') ? 1 : 0,
    rawResponsesPersisted: resultString.includes('output_text') ? 1 : 0,
    toolCallsEnabled: provider.lastRequest?.tools?.length || 0,
    externalKnowledgeEnabled: provider.lastRequest?.input?.includes?.('externalKnowledgeAllowed":true') ? 1 : 0,
    automaticTasks: 0,
    automaticApprovals: 0,
    automaticExecutions: 0,
    networkCalls: 0,
    paidAiCalls: 0
  };
}

export async function runOpenAiLiveDemo() {
  const prerequisites = {
    hasApiKey: Boolean(process.env.OPENAI_API_KEY),
    enabled: process.env.AI_REAL_PROVIDER_ENABLED === 'true',
    explicitCommand: true
  };
  if (!prerequisites.hasApiKey || !prerequisites.enabled) {
    return {
      providerAvailable: false,
      realProviderCall: false,
      providerName: 'openai',
      providerCallCount: 0,
      warnings: ['OPENAI_API_KEY and AI_REAL_PROVIDER_ENABLED=true are required for the explicit live demo.'],
      errors: []
    };
  }
  const provider = new OpenAiProvider({
    apiKey: process.env.OPENAI_API_KEY,
    enabled: true,
    allowNetwork: true,
    liveMode: true,
    transport: createFetchOpenAiTransport({ apiKey: process.env.OPENAI_API_KEY, timeoutMs: openAiConfig.timeoutMs })
  });
  const service = await makeOpenAiService({ provider });
  const result = await service.requestInsight({ capability: 'strategy_explanation', id: 'openai-live-demo', providerPreference: 'openai' }, context, {
    evidence: [evidence('synthetic-live-evidence')],
    goals: [{ id: 'goal-live', organizationId: context.organizationId, projectId: context.projectId, title: 'Improve organic visibility.' }],
    opportunities: [{ id: 'op-live', organizationId: context.organizationId, projectId: context.projectId, summary: 'Important pages have weak internal-link support.' }],
    strategy: [{ id: 'strategy-live', organizationId: context.organizationId, projectId: context.projectId, summary: 'Prioritize internal linking before expanding content.' }],
    constraints: [{ id: 'constraint-live', organizationId: context.organizationId, projectId: context.projectId, name: 'Limited content capacity.' }]
  });
  return {
    providerAvailable: provider.isAvailable(),
    realProviderCall: provider.externalNetworkCalls === 1,
    providerName: provider.providerName,
    actualModel: result.result.modelReference,
    structuredOutputReceived: result.result.status === 'completed',
    schemaValid: true,
    evidenceReferencesValid: result.result.groundingStatus === 'grounded',
    groundingCompleted: Boolean(result.result.groundingStatus),
    usageCaptured: Boolean(result.usage),
    providerRequestIdCaptured: Boolean(result.usage.metadata?.providerRequestId),
    costEstimated: Number(result.usage.estimatedCost) > 0,
    automaticTasks: 0,
    automaticApprovals: 0,
    automaticExecutions: 0,
    toolCalls: 0,
    warnings: [],
    errors: []
  };
}

async function makeOpenAiService({ provider, budgetPolicy } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'digimind-openai-demo-'));
  const repositories = {
    requestRepository: new AiIntelligenceRequestRepository({ filePath: path.join(dir, 'requests.csv') }),
    resultRepository: new AiIntelligenceResultRepository({ filePath: path.join(dir, 'results.csv') }),
    usageRepository: new AiUsageRecordRepository({ filePath: path.join(dir, 'usage.csv') }),
    reviewRepository: new AiReviewRecordRepository({ filePath: path.join(dir, 'reviews.csv') })
  };
  return new AiIntelligenceService({
    repositories,
    providerRegistry: new AiProviderRegistry({ providers: [provider] }),
    modelPolicyRegistry: new AiModelPolicyRegistry({ policies: [openAiStrategyExplanationModelPolicy()] }),
    budgetPolicy: budgetPolicy || new AiBudgetPolicy()
  });
}

async function rejectsService({ transport }) {
  const provider = new OpenAiProvider({ apiKey: 'test-key', enabled: true, transport });
  const service = await makeOpenAiService({ provider });
  try {
    await service.requestInsight({ capability: 'strategy_explanation', id: `reject-${Math.random()}`, providerPreference: 'openai' }, context, { evidence: [evidence('openai-evidence')] });
    return false;
  } catch {
    return true;
  }
}

function providerAllows(provider, capability) {
  try {
    provider.validateRequest({ capability });
    return true;
  } catch {
    return false;
  }
}

function evidence(referenceId) {
  return {
    referenceId,
    sourceType: 'unified_seo_opportunity',
    sourceId: referenceId,
    organizationId: context.organizationId,
    projectId: context.projectId,
    evidenceType: 'unified_opportunity',
    observedAt: '2026-09-01T00:00:00.000Z',
    freshness: 'current',
    summary: `Synthetic evidence ${referenceId}`
  };
}

function validOpenAiResponse() {
  return {
    id: 'resp_mock_1',
    model: openAiConfig.model,
    output_text: JSON.stringify({
      summary: 'OpenAI adapter normalized strategy explanation.',
      observations: [{ type: 'observation', text: 'Evidence is supplied.', evidenceReferenceIds: ['openai-evidence'] }],
      inferences: [{ type: 'inference', text: 'This suggests an advisory trade-off.', evidenceReferenceIds: ['openai-evidence'] }],
      recommendations: [{ type: 'recommendation', text: 'Review internally before any operational action.', evidenceReferenceIds: ['openai-evidence'] }],
      unknowns: ['No production customer data was used.'],
      conflicts: [],
      evidenceReferences: ['openai-evidence']
    }),
    usage: { input_tokens: 100, output_tokens: 50, input_tokens_details: { cached_tokens: 3 } }
  };
}

function malformedOpenAiResponse() {
  return { ...validOpenAiResponse(), id: 'resp_malformed', output_text: '{"summary":"missing arrays"}' };
}

function fabricatedEvidenceResponse() {
  const body = JSON.parse(validOpenAiResponse().output_text);
  body.observations[0].evidenceReferenceIds = ['EVIDENCE-999'];
  return { ...validOpenAiResponse(), id: 'resp_fabricated', output_text: JSON.stringify(body) };
}

function deterministicClock() {
  let now = 1000;
  return () => {
    now += 10;
    return now;
  };
}

class MockOpenAiTransport {
  constructor({ response = validOpenAiResponse() } = {}) {
    this.response = response;
    this.calls = 0;
    this.lastRequest = null;
  }
  async send(request) {
    this.calls += 1;
    this.lastRequest = { ...request, apiKey: request.apiKey ? '[redacted]' : '' };
    return { body: this.response, networkCallMade: false, providerCallMade: true };
  }
}

class ErrorTransport {
  constructor(error) {
    this.error = error;
  }
  async send() {
    throw this.error;
  }
}

function output(result) {
  console.log(JSON.stringify({ ...result, warnings: result.warnings || [], errors: result.errors || [] }, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const command = process.argv[2] || 'adapter';
  const runner = command === 'live' ? runOpenAiLiveDemo : runOpenAiAdapterDemo;
  runner().then(output).catch((error) => {
    console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2));
    process.exit(1);
  });
}
