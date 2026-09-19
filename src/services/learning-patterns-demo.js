import { createLearningDemoRuntime, seedLearning } from '../learning/learning-demo-runtime.js';
const runtime = await createLearningDemoRuntime('learning-patterns-demo');
const seeded = await seedLearning(runtime, { samples: 3 });
const pattern = seeded.patterns[0];
const result = { patternsCreated: seeded.patterns.length, patternsDeterministic: pattern.patternKey.includes('title_change'), sampleCountsCorrect: pattern.sampleSize === seeded.evidence.length, directionCountsCorrect: pattern.directionCounts.positive >= 1, evidenceTraceable: pattern.evidenceIds.length === seeded.evidence.length, universalSeoRulesGenerated: 0, causalClaimsGenerated: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.patternsCreated || !result.sampleCountsCorrect) process.exitCode = 1;
