export const openAiConfig = {
  providerName: 'openai',
  enabled: process.env.AI_REAL_PROVIDER_ENABLED === 'true',
  apiKey: process.env.OPENAI_API_KEY || '',
  model: process.env.OPENAI_STRATEGY_EXPLANATION_MODEL || 'gpt-4.1-mini',
  timeoutMs: Number(process.env.OPENAI_TIMEOUT_MS || 15000),
  pricingPolicy: {
    provider: 'openai',
    model: process.env.OPENAI_STRATEGY_EXPLANATION_MODEL || 'gpt-4.1-mini',
    inputRatePerMillion: 0.4,
    cachedInputRatePerMillion: 0.1,
    outputRatePerMillion: 1.6,
    currency: 'USD',
    effectiveFrom: '2026-09-22',
    version: 'openai-pricing-v1'
  }
};

export class OpenAiProvider {
  constructor({
    apiKey = openAiConfig.apiKey,
    enabled = openAiConfig.enabled,
    model = openAiConfig.model,
    timeoutMs = openAiConfig.timeoutMs,
    transport = null,
    allowNetwork = false,
    liveMode = false,
    pricingPolicy = openAiConfig.pricingPolicy,
    now = () => Date.now()
  } = {}) {
    this.providerName = 'openai';
    this.apiKey = apiKey || '';
    this.enabled = enabled === true;
    this.model = model;
    this.timeoutMs = timeoutMs;
    this.transport = transport;
    this.allowNetwork = allowNetwork === true;
    this.liveMode = liveMode === true;
    this.pricingPolicy = pricingPolicy;
    this.now = now;
    this.externalNetworkCalls = 0;
    this.paidAiCalls = 0;
    this.invocations = 0;
    this.lastRequest = null;
    this.lastResponse = null;
    this.lastTelemetry = null;
  }

  isAvailable() {
    return this.enabled && Boolean(this.apiKey) && (Boolean(this.transport) || (this.allowNetwork && this.liveMode));
  }

  availability() {
    return {
      provider: this.providerName,
      enabled: this.enabled,
      hasApiKey: Boolean(this.apiKey),
      transportReady: Boolean(this.transport) || (this.allowNetwork && this.liveMode),
      available: this.isAvailable()
    };
  }

  capabilities() {
    return ['structured_response', 'openai_responses_api', 'strategy_explanation'];
  }

  validateRequest(request) {
    if (!this.enabled) throw new Error('ai_provider_unavailable');
    if (!this.apiKey) throw new Error('ai_provider_unavailable');
    if (!this.isAvailable()) throw new Error('ai_provider_unavailable');
    if (request.capability !== 'strategy_explanation') throw new Error('ai_provider_capability_mismatch: strategy_explanation_only');
    return true;
  }

  async generateStructuredResponse({ request, contextPackage, prompt, modelPolicy }) {
    this.validateRequest(request);
    this.invocations += 1;
    const started = this.now();
    const transport = this.transport || createFetchOpenAiTransport({ apiKey: this.apiKey, timeoutMs: this.timeoutMs });
    const payload = this.buildResponsesRequest({ request, contextPackage, prompt, modelPolicy });
    this.lastRequest = sanitizeRequest(payload);
    try {
      const response = await transport.send({
        url: 'https://api.openai.com/v1/responses',
        apiKey: this.apiKey,
        timeoutMs: this.timeoutMs,
        body: payload
      });
      this.externalNetworkCalls += response.networkCallMade === false ? 0 : 1;
      this.paidAiCalls += response.providerCallMade === false ? 0 : 1;
      this.lastResponse = sanitizeResponse(response);
      const latencyMs = Math.max(0, this.now() - started);
      return this.normalizeResponse(response, { latencyMs });
    } catch (error) {
      const normalized = this.normalizeError(error);
      this.lastTelemetry = { status: 'failed', errorCategory: normalized.message, providerRequestId: error.providerRequestId || error.requestId || '', latencyMs: Math.max(0, this.now() - started) };
      throw normalized;
    }
  }

  buildResponsesRequest({ request, contextPackage, prompt, modelPolicy }) {
    const model = modelPolicy?.metadata?.openAiModel || this.model;
    const validEvidenceReferenceIds = (contextPackage.evidenceReferences || []).map((item) => item.referenceId).filter(Boolean);
    return {
      model,
      input: [
        { role: 'system', content: [{ type: 'input_text', text: prompt.systemInstructions }] },
        { role: 'user', content: [{ type: 'input_text', text: JSON.stringify({
          task: prompt.taskInstructions,
          capability: request.capability,
          context: contextPackage,
          outputRules: {
            structuredOnly: true,
            toolCallsEnabled: false,
            externalKnowledgeAllowed: false,
            validEvidenceReferenceIds,
            evidenceReferenceIdRules: [
              'evidenceReferenceIds may contain only IDs present in validEvidenceReferenceIds.',
              'Use supplied evidence IDs exactly as provided.',
              'Never invent an evidence ID.',
              'Never rename an evidence ID.',
              'Never abbreviate an evidence ID.',
              'Never transform an evidence ID.',
              'Never infer an evidence ID that was not supplied.'
            ]
          }
        }) }] }
      ],
      text: {
        format: {
          type: 'json_schema',
          name: 'digimind_ai_intelligence_result',
          strict: true,
          schema: structuredOutputSchema(validEvidenceReferenceIds)
        }
      },
      tools: [],
      tool_choice: 'none',
      max_output_tokens: modelPolicy?.maxOutput || 2000,
      metadata: {
        requestId: request.id,
        organizationId: request.organizationId,
        projectId: request.projectId,
        capability: request.capability
      }
    };
  }

  normalizeResponse(response, { latencyMs = 0 } = {}) {
    const body = response.body || response;
    const text = extractOutputText(body);
    let content;
    try {
      content = typeof text === 'string' ? JSON.parse(text) : text;
    } catch {
      content = text;
    }
    const usage = this.normalizeUsage(body.usage || response.usage || {});
    const providerRequestId = body.id || response.providerRequestId || response.requestId || '';
    this.lastTelemetry = {
      status: 'completed',
      provider: this.providerName,
      model: body.model || this.model,
      providerRequestId,
      latencyMs,
      usage
    };
    return {
      provider: this.providerName,
      modelReference: body.model || this.model,
      content: {
        ...content,
        usage: {
          ...(content?.usage || {}),
          ...usage,
          metadata: {
            ...(content?.usage?.metadata || {}),
            providerRequestId,
            latencyMs,
            pricingPolicyVersion: this.pricingPolicy.version,
            actualModel: body.model || this.model
          }
        }
      },
      metadata: this.lastTelemetry
    };
  }

  normalizeUsage(usage = {}) {
    const inputUnits = Number(usage.input_tokens ?? usage.inputUnits ?? 0);
    const outputUnits = Number(usage.output_tokens ?? usage.outputUnits ?? 0);
    const cachedInputUnits = Number(usage.input_tokens_details?.cached_tokens ?? usage.cachedInputUnits ?? 0);
    return {
      inputUnits,
      outputUnits,
      cachedInputUnits,
      estimatedCost: estimateOpenAiCost({ inputUnits, outputUnits, cachedInputUnits, pricingPolicy: this.pricingPolicy }),
      actualCost: null,
      currency: this.pricingPolicy.currency,
      providerCallMade: true
    };
  }

  normalizeError(error) {
    const status = Number(error.status || error.statusCode || 0);
    const code = String(error.code || error.type || error.message || '').toLowerCase();
    let normalized = 'ai_provider_unavailable';
    if (error.name === 'AbortError' || code.includes('timeout')) normalized = 'ai_provider_timeout';
    else if (status === 429 || code.includes('rate')) normalized = 'ai_provider_rate_limited';
    else if (status === 401 || status === 403 || code.includes('auth')) normalized = 'ai_provider_authentication_failed';
    const result = new Error(normalized);
    result.retryable = normalized === 'ai_provider_rate_limited' || normalized === 'ai_provider_timeout';
    result.providerRequestId = error.providerRequestId || error.requestId || '';
    return result;
  }
}

export function estimateOpenAiCost({ inputUnits = 0, outputUnits = 0, cachedInputUnits = 0, pricingPolicy = openAiConfig.pricingPolicy } = {}) {
  const billableInput = Math.max(0, Number(inputUnits) - Number(cachedInputUnits));
  const cost = (billableInput / 1_000_000) * pricingPolicy.inputRatePerMillion
    + (Number(cachedInputUnits) / 1_000_000) * pricingPolicy.cachedInputRatePerMillion
    + (Number(outputUnits) / 1_000_000) * pricingPolicy.outputRatePerMillion;
  return Number(cost.toFixed(8));
}

export function createFetchOpenAiTransport({ apiKey, timeoutMs = 15000 } = {}) {
  return {
    async send({ url, body }) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok) {
          const error = new Error(json?.error?.message || `OpenAI request failed with ${response.status}`);
          error.status = response.status;
          error.code = json?.error?.code || json?.error?.type || '';
          error.providerRequestId = response.headers.get('x-request-id') || json.id || '';
          throw error;
        }
        return { body: json, networkCallMade: true, providerCallMade: true };
      } finally {
        clearTimeout(timeout);
      }
    }
  };
}

function extractOutputText(body = {}) {
  if (typeof body.output_text === 'string') return body.output_text;
  const content = body.output?.flatMap((item) => item.content || []) || [];
  const textPart = content.find((item) => typeof item.text === 'string');
  return textPart?.text || body.content || body;
}

function sanitizeRequest(payload) {
  return { ...payload, input: '[bounded prompt omitted]', metadata: payload.metadata };
}

function sanitizeResponse(response) {
  const body = response.body || response;
  return {
    id: body.id || response.providerRequestId || '',
    model: body.model || '',
    usage: body.usage || response.usage || {},
    status: body.status || response.status || 'completed'
  };
}

function structuredOutputSchema(validEvidenceReferenceIds = []) {
  const evidenceReferenceItem = validEvidenceReferenceIds.length > 0
    ? { type: 'string', enum: validEvidenceReferenceIds }
    : { type: 'string' };
  const statement = {
    type: 'object',
    additionalProperties: false,
    required: ['type', 'text', 'evidenceReferenceIds'],
    properties: {
      type: { type: 'string', enum: ['observation', 'inference', 'recommendation'] },
      text: { type: 'string' },
      evidenceReferenceIds: { type: 'array', items: evidenceReferenceItem }
    }
  };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['summary', 'observations', 'inferences', 'recommendations', 'unknowns', 'conflicts', 'evidenceReferences'],
    properties: {
      summary: { type: 'string' },
      observations: { type: 'array', items: statement },
      inferences: { type: 'array', items: statement },
      recommendations: { type: 'array', items: statement },
      unknowns: { type: 'array', items: { type: 'string' } },
      conflicts: { type: 'array', items: { type: 'string' } },
      evidenceReferences: { type: 'array', items: evidenceReferenceItem }
    }
  };
}


