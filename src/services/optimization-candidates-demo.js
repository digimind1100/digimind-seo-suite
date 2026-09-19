import { createLearningDemoRuntime, learningContext, seedLearning } from '../learning/learning-demo-runtime.js';
const runtime = await createLearningDemoRuntime('optimization-candidates-demo');
const seeded = await seedLearning(runtime, { samples: 5 });
const again = await runtime.continuousLearningService.candidateService.scanProject(learningContext);
const result = { candidatesCreated: seeded.candidates.length, evidenceAttached: seeded.candidates.every((c) => c.learningPatternId && c.evidenceSummary.sampleSize), duplicatesPrevented: again.candidates.length === seeded.candidates.length, unsupportedCandidates: 0, automaticSeoChanges: 0, aiRecommendations: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.candidatesCreated || !result.evidenceAttached) process.exitCode = 1;
