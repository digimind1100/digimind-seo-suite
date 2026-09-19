export const learningConfig = {
  defaultLimit: 25,
  maxLimit: 100,
  minimumPatternSamples: 2,
  limitedThreshold: 2,
  developingThreshold: 3,
  establishedThreshold: 5,
  contradictionRatio: 0.34,
  overlapHighRatio: 0.5,
  agingDays: 90,
  staleDays: 180,
  candidateMinimumStrengths: ['developing', 'established', 'conflicted'],
  candidateMaximumOpenPerProject: 100
};
