export class OpportunityExplanationService {
  explain(opportunity, { relationships = [] } = {}) {
    return {
      opportunityId: opportunity.id,
      whyExists: opportunity.summary,
      sourceReferences: opportunity.sourceReferences || [],
      evidenceReferences: opportunity.evidenceReferences || [],
      affectedEntities: opportunity.entityReferences || [],
      freshness: opportunity.freshness || { state: 'unknown' },
      conflictsVisible: (opportunity.priorityDimensions?.evidenceStrength === 'conflicted') || Boolean(opportunity.metadata?.conflictingEvidence),
      recurring: Boolean(opportunity.recurrenceOfOpportunityId),
      taskLink: opportunity.taskId ? { taskId: opportunity.taskId } : null,
      lifecycleHistory: opportunity.metadata?.lifecycleHistory || [],
      relationships,
      llmCalls: 0,
      causalClaimsGenerated: 0,
      causalImpactEstablished: false
    };
  }
}
