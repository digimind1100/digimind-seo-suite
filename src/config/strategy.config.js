export const strategyConfig = {
  ruleVersion: 'strategy-foundation-v1',
  defaultPolicyId: 'balanced',
  policies: {
    balanced: { id: 'balanced', version: '2026-09-21', emphasis: ['evidence', 'goals', 'constraints'] },
    growth: { id: 'growth', version: '2026-09-21', emphasis: ['goal_alignment', 'content_growth'] },
    technical_recovery: { id: 'technical_recovery', version: '2026-09-21', emphasis: ['technical', 'indexability'] },
    content_growth: { id: 'content_growth', version: '2026-09-21', emphasis: ['content_growth'] },
    authority_growth: { id: 'authority_growth', version: '2026-09-21', emphasis: ['authority_building'] }
  },
  priorityBands: ['critical_attention', 'high', 'medium', 'low', 'monitor', 'insufficient_evidence'],
  alignmentTypes: ['direct', 'supporting', 'indirect', 'none', 'unknown', 'conflicted'],
  dependencyTypes: ['requires', 'recommended_before', 'blocks', 'unblocks', 'supports', 'conflicts_with'],
  sequenceStages: ['foundations', 'high_attention', 'growth', 'authority', 'monitoring', 'blocked'],
  planningHorizons: ['immediate', 'short_term', 'medium_term', 'long_term', 'monitoring', 'blocked'],
  maxOpportunitiesPerPlan: 50,
  maxRecommendationsPerPlan: 25,
  maxDependenciesPerRecommendation: 10,
  maxThemesPerPlan: 8,
  historyLimit: 20,
  comparisonLimit: 50
};
