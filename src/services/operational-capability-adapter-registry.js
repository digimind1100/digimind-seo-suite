export class OperationalCapabilityAdapterRegistry {
  constructor({ capabilityRegistry, adapters = [] } = {}) {
    if (!capabilityRegistry) throw new Error('capabilityRegistry is required');
    const byId = new Map();
    for (const adapter of adapters) {
      validateAdapter(capabilityRegistry, adapter);
      if (byId.has(adapter.capabilityId)) throw new Error(`Duplicate capability adapter: ${adapter.capabilityId}`);
      byId.set(adapter.capabilityId, Object.freeze(adapter));
    }
    this.capabilityRegistry = capabilityRegistry;
    this.adapters = Object.freeze([...byId.values()]);
    this.byId = byId;
    Object.freeze(this);
  }

  get(capabilityId) {
    return this.byId.get(capabilityId) || null;
  }

  require(capabilityId) {
    const adapter = this.get(capabilityId);
    if (!adapter) throw new Error(`Capability adapter unavailable: ${capabilityId}`);
    return adapter;
  }

  list() {
    return [...this.adapters];
  }
}

export class DeterministicControlPlaneCapabilityAdapter {
  constructor({ capabilityId, mode = 'synchronous', owningService, methodName, revalidationScope = [], resultType = 'coordination_artifact', asyncDispatch = false } = {}) {
    this.capabilityId = capabilityId;
    this.mode = mode;
    this.owningService = owningService;
    this.methodName = methodName;
    this.revalidationScope = Object.freeze([...revalidationScope]);
    this.resultType = resultType;
    this.asyncDispatch = Boolean(asyncDispatch);
    Object.freeze(this);
  }

  async coordinate(context = {}) {
    if (context.capabilityId !== this.capabilityId) throw new Error('capability_adapter_identity_mismatch');
    if (!this.owningService || typeof this.owningService[this.methodName] !== 'function') throw new Error(`Capability method unavailable: ${this.capabilityId}`);
    const response = await this.owningService[this.methodName]({
      organizationId: context.organizationId,
      projectId: context.projectId,
      capabilityId: this.capabilityId,
      nodeId: context.node?.nodeId,
      needId: context.node?.needId,
      inputFingerprint: context.node?.inputFingerprint
    });
    return normalizeAdapterResponse(response, {
      organizationId: context.organizationId,
      projectId: context.projectId,
      resultType: this.resultType,
      asyncDispatch: this.asyncDispatch
    });
  }
}

export function validateAdapter(capabilityRegistry, adapter = {}) {
  if (!adapter.capabilityId) throw new Error('adapter capabilityId is required');
  if (typeof adapter.coordinate !== 'function') throw new Error('adapter coordinate method is required');
  const capability = capabilityRegistry.require(adapter.capabilityId);
  if (capability.authorityClass === 'human_authority_required' || capability.authorityClass === 'forbidden') throw new Error(`Adapter cannot target protected authority capability: ${adapter.capabilityId}`);
  if (capability.mutabilityClass === 'external_side_effect') throw new Error(`Adapter cannot target external side-effect capability: ${adapter.capabilityId}`);
  if (!capability.allowedForSystemActor) throw new Error(`Adapter capability is not system-actor eligible: ${adapter.capabilityId}`);
  return true;
}

function normalizeAdapterResponse(response = {}, context = {}) {
  const resultRefs = Array.isArray(response.resultRefs) ? response.resultRefs : [{
    id: response.id || `${context.resultType}-${Date.now()}`,
    type: response.type || context.resultType,
    organizationId: context.organizationId,
    projectId: context.projectId,
    status: response.status || (context.asyncDispatch ? 'accepted' : 'completed')
  }];
  return {
    accepted: response.accepted !== false,
    changed: Boolean(response.changed),
    asyncDispatch: Boolean(response.asyncDispatch || context.asyncDispatch),
    uncertainDispatch: Boolean(response.uncertainDispatch),
    resultRefs,
    warnings: Array.isArray(response.warnings) ? response.warnings : [],
    reasonCodes: Array.isArray(response.reasonCodes) ? response.reasonCodes : []
  };
}
