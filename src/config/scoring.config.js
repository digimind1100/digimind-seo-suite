export const scoringConfig = {
  defaults: {
    relevanceScore: 3,
    authorityPotentialScore: 4,
    easeScore: 4,
    spamRiskScore: 2,
    finalPriorityScore: 30
  },
  weights: {
    relevance: 0.4,
    authority: 0.25,
    ease: 0.2,
    spam: 0.15
  },
  boosts: {
    highPriority: 1,
    spamPenalty: 2
  }
};
