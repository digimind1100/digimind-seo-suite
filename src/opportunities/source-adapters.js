import { createOpportunityCandidate } from '../models/opportunities.js';

export class OpportunitySourceAdapter {
  constructor({ adapterName, supportedSourceType }) {
    this.adapterName = adapterName;
    this.supportedSourceType = supportedSourceType;
  }
  supports(source = {}) { return source.sourceType === this.supportedSourceType || source.entityType === this.supportedSourceType; }
  validate(source = {}, context = {}) {
    return Boolean(source && source.organizationId === context.organizationId && source.projectId === context.projectId);
  }
  isEligible() { return { status: 'unsupported', reason: 'adapter_not_implemented' }; }
  normalize() { return null; }
}

export class TechnicalIssueOpportunityAdapter extends OpportunitySourceAdapter {
  constructor() { super({ adapterName: 'technical-issue-opportunity-adapter', supportedSourceType: 'technical_issue' }); }
  supports(source = {}) { return super.supports(source) || Boolean(source.issueCode && source.snapshotId); }
  isEligible(source = {}) { return source.status === 'open' ? { status: 'eligible' } : { status: 'ineligible', reason: 'technical_issue_not_open' }; }
  normalize(source = {}) {
    return candidate(source, {
      sourceType: 'technical_issue',
      opportunityType: source.issueCode || 'technical_issue',
      category: 'technical',
      title: source.title || `Resolve ${source.issueCode}`,
      summary: source.description || 'Technical issue requires review.',
      scope: 'technical',
      primaryEntityType: source.projectPageId ? 'page' : 'technical_issue',
      primaryEntityId: source.projectPageId || source.id,
      priorityDimensions: { impactPotential: severityImpact(source.severity), urgency: source.severity === 'critical' ? 'high' : 'medium', effort: 'unknown', evidenceStrength: 'developing', risk: source.severity === 'critical' ? 'high' : 'medium' },
      actionConcept: source.issueCode
    });
  }
}

export class ContentOpportunitySourceAdapter extends OpportunitySourceAdapter {
  constructor() { super({ adapterName: 'content-opportunity-source-adapter', supportedSourceType: 'content_opportunity' }); }
  supports(source = {}) { return super.supports(source) || Boolean(source.opportunityType && source.detectedAt && Object.prototype.hasOwnProperty.call(source, 'evidence')); }
  isEligible(source = {}) { return ['new', 'reviewing', 'accepted'].includes(source.status) ? { status: 'eligible' } : { status: 'ineligible', reason: 'content_opportunity_inactive' }; }
  normalize(source = {}) {
    return candidate(source, {
      sourceType: 'content_opportunity',
      opportunityType: source.opportunityType,
      category: 'content',
      title: `Content opportunity: ${source.opportunityType}`,
      summary: source.evidence?.summary || `Review content opportunity ${source.opportunityType}.`,
      scope: source.contentItemId ? 'content' : source.projectPageId ? 'page' : 'project',
      primaryEntityType: source.contentItemId ? 'content' : source.projectPageId ? 'page' : 'content_opportunity',
      primaryEntityId: source.contentItemId || source.projectPageId || source.id,
      priorityDimensions: { impactPotential: priorityImpact(source.priority), urgency: priorityImpact(source.priority), effort: 'medium', evidenceStrength: 'developing', risk: 'low' },
      actionConcept: source.opportunityType
    });
  }
}

export class SearchPerformanceSignalOpportunityAdapter extends OpportunitySourceAdapter {
  constructor() { super({ adapterName: 'search-performance-signal-opportunity-adapter', supportedSourceType: 'search_performance_signal' }); }
  supports(source = {}) { return super.supports(source) || Boolean(source.signalType && source.periodStart && source.periodEnd); }
  isEligible(source = {}) { return ['new', 'reviewing', 'accepted'].includes(source.status) ? { status: 'eligible' } : { status: 'ineligible', reason: 'performance_signal_inactive' }; }
  normalize(source = {}) {
    return candidate(source, {
      sourceType: 'search_performance_signal',
      opportunityType: source.signalType,
      category: 'search_performance',
      title: `Search performance opportunity: ${source.signalType}`,
      summary: `Review search performance signal ${source.signalType}.`,
      scope: source.projectPageId ? 'page' : source.keywordId ? 'keyword' : 'project',
      primaryEntityType: source.projectPageId ? 'page' : source.keywordId ? 'keyword' : 'search_performance_signal',
      primaryEntityId: source.projectPageId || source.keywordId || source.id,
      priorityDimensions: { impactPotential: priorityImpact(source.priority), urgency: priorityImpact(source.priority), effort: 'low', evidenceStrength: 'limited', risk: 'low' },
      actionConcept: source.signalType
    });
  }
}

export class OptimizationCandidateOpportunityAdapter extends OpportunitySourceAdapter {
  constructor() { super({ adapterName: 'optimization-candidate-opportunity-adapter', supportedSourceType: 'optimization_candidate' }); }
  supports(source = {}) { return super.supports(source) || Boolean(source.candidateType && source.evidenceStrength && source.subjectType); }
  isEligible(source = {}) { return ['new', 'reviewing', 'accepted'].includes(source.status) ? { status: 'eligible' } : { status: 'ineligible', reason: 'optimization_candidate_inactive' }; }
  normalize(source = {}) {
    return candidate(source, {
      sourceType: 'optimization_candidate',
      opportunityType: source.candidateType,
      category: 'optimization',
      title: source.title,
      summary: source.summary,
      scope: source.subjectType === 'technical_issue' ? 'technical' : source.subjectType || 'project',
      primaryEntityType: source.subjectType,
      primaryEntityId: source.subjectId,
      priorityDimensions: { impactPotential: evidenceImpact(source.evidenceStrength), urgency: 'unknown', effort: 'unknown', evidenceStrength: source.evidenceStrength, risk: 'unknown' },
      actionConcept: source.candidateType
    });
  }
}

export class SiteIntelligenceOpportunityAdapter extends OpportunitySourceAdapter {
  constructor() { super({ adapterName: 'site-intelligence-opportunity-adapter', supportedSourceType: 'site_intelligence' }); }
  supports(source = {}) { return super.supports(source) || Boolean(source.findingType && source.sourceDomain === 'site_intelligence'); }
  isEligible(source = {}) { return source.findingType ? { status: 'eligible' } : { status: 'ineligible', reason: 'site_finding_missing_actionable_condition' }; }
  normalize(source = {}) {
    return candidate(source, {
      sourceType: 'site_intelligence',
      opportunityType: source.findingType,
      category: 'site_architecture',
      title: source.title || `Site opportunity: ${source.findingType}`,
      summary: source.summary || 'Review site intelligence finding.',
      scope: source.scope || 'site',
      primaryEntityType: source.primaryEntityType || 'site',
      primaryEntityId: source.primaryEntityId || source.id,
      priorityDimensions: { impactPotential: 'medium', urgency: 'unknown', effort: 'unknown', evidenceStrength: 'limited', risk: 'unknown' },
      actionConcept: source.findingType
    });
  }
}

export class BacklinkOpportunityAdapter extends OpportunitySourceAdapter {
  constructor() { super({ adapterName: 'backlink-opportunity-adapter', supportedSourceType: 'backlink_prospect' }); }
  supports(source = {}) { return super.supports(source) || Boolean(source.domain && source.websiteUrl && source.category); }
  isEligible(source = {}) { return ['shortlisted', 'approved', 'new'].includes(source.status) ? { status: 'eligible' } : { status: 'ineligible', reason: 'prospect_not_actionable' }; }
  normalize(source = {}) {
    return candidate(source, {
      sourceType: 'backlink_prospect',
      opportunityType: 'backlink_outreach',
      category: 'backlink',
      title: `Backlink prospect: ${source.domain}`,
      summary: `Evaluate backlink prospect ${source.domain}.`,
      scope: 'prospect',
      primaryEntityType: 'prospect',
      primaryEntityId: source.id || source.domain,
      priorityDimensions: { impactPotential: priorityImpact(source.priority), urgency: 'unknown', effort: 'medium', evidenceStrength: 'limited', risk: 'medium' },
      actionConcept: 'backlink_outreach'
    });
  }
}

function candidate(source, input) {
  const observedAt = source.detectedAt || source.createdAt || source.capturedAt || source.fetchedAt || new Date().toISOString();
  const sourceType = input.sourceType;
  return createOpportunityCandidate({
    organizationId: source.organizationId,
    projectId: source.projectId,
    ...input,
    sourceReferences: [{ entityType: sourceType, entityId: source.id || source.domain, sourceDomain: sourceType, relationship: 'created_from', observedAt }],
    evidenceReferences: [{ entityType: sourceType, entityId: source.id || source.domain, sourceType, relationship: 'supporting', observedAt }],
    entityReferences: [{ entityType: input.primaryEntityType, entityId: input.primaryEntityId, relationship: 'primary' }],
    freshness: { state: 'current', observedAt },
    metadata: { sourceStatus: source.status || '', sourcePreserved: true }
  });
}
function priorityImpact(priority = '') { return ({ critical: 'high', urgent: 'high', high: 'high', normal: 'medium', medium: 'medium', low: 'low' })[priority] || 'unknown'; }
function severityImpact(severity = '') { return ({ critical: 'high', error: 'high', warning: 'medium', info: 'low' })[severity] || 'unknown'; }
function evidenceImpact(strength = '') { return ({ established: 'high', developing: 'medium', limited: 'medium', conflicted: 'unknown', insufficient: 'unknown' })[strength] || 'unknown'; }

export function defaultOpportunitySourceAdapters() {
  return [
    new TechnicalIssueOpportunityAdapter(),
    new ContentOpportunitySourceAdapter(),
    new SearchPerformanceSignalOpportunityAdapter(),
    new OptimizationCandidateOpportunityAdapter(),
    new SiteIntelligenceOpportunityAdapter(),
    new BacklinkOpportunityAdapter()
  ];
}
