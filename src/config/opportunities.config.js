export const opportunitiesConfig = {
  scanLimit: 100,
  portfolioLimit: 100,
  relationshipLimit: 200,
  freshnessDays: { current: 30, aging: 90, stale: 180 },
  eligibleSourceTypes: ['technical_issue', 'content_opportunity', 'search_performance_signal', 'optimization_candidate', 'site_intelligence', 'backlink_prospect'],
  priorityDefaults: {
    impactPotential: 'unknown',
    urgency: 'unknown',
    effort: 'unknown',
    evidenceStrength: 'limited',
    businessAlignment: 'unknown',
    risk: 'unknown',
    freshness: 'unknown'
  }
};
