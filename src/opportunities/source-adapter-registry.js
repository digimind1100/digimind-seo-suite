export class OpportunitySourceAdapterRegistry {
  constructor({ adapters = [] } = {}) {
    this.adapters = new Map();
    adapters.forEach((adapter) => this.register(adapter));
  }
  register(adapter) {
    if (!adapter?.adapterName) throw new Error('Opportunity adapter must define adapterName.');
    this.adapters.set(adapter.adapterName, adapter);
    return adapter;
  }
  list() { return [...this.adapters.values()]; }
  resolve(source) { return this.list().find((adapter) => adapter.supports(source)) || null; }
  normalize(source, context = {}) {
    const adapter = this.resolve(source);
    if (!adapter) return { status: 'unsupported', reason: 'unsupported_opportunity_source', candidate: null };
    if (!adapter.validate(source, context)) return { status: 'unsupported', reason: 'opportunity_cross_project_reference', candidate: null, adapter };
    const eligibility = adapter.isEligible(source, context);
    if (eligibility.status !== 'eligible') return { ...eligibility, candidate: null, adapter };
    return { status: 'eligible', candidate: adapter.normalize(source, context), adapter };
  }
}
