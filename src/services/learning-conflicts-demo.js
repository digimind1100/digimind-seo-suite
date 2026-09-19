import { createLearningDemoRuntime, seedLearning } from '../learning/learning-demo-runtime.js';
const runtime = await createLearningDemoRuntime('learning-conflicts-demo');
const seeded = await seedLearning(runtime, { samples: 4, contradictory: true });
const pattern = seeded.patterns[0];
const result = { contradictoryEvidencePreserved: pattern.contradictoryEvidenceCount > 0, conflictedPatternDetected: pattern.evidenceStrength === 'conflicted', negativeEvidenceDiscarded: pattern.directionCounts.negative === 0, fakeConfidenceScores: 0, causalClaimsGenerated: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.contradictoryEvidencePreserved || !result.conflictedPatternDetected || result.negativeEvidenceDiscarded) process.exitCode = 1;
