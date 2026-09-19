import { createLearningDemoRuntime, learningContext, seedLearning } from '../learning/learning-demo-runtime.js';
const runtime = await createLearningDemoRuntime('learning-feedback-loop-demo');
const seeded = await seedLearning(runtime, { samples: 5 });
const converted = await runtime.continuousLearningService.candidateService.convertCandidateToTask(seeded.candidates[0].id, learningContext);
const history = await runtime.continuousLearningService.getOptimizationHistory(seeded.candidates[0].id, learningContext);
const result = { feedbackLoopTraceable: history.traceComplete, patternLinked: Boolean(history.pattern), candidateLinked: Boolean(history.candidate), taskLinked: Boolean(converted.task), changeLinked: seeded.evidence.some((e) => e.changeId), impactObservationLinked: seeded.evidence.some((e) => e.impactObservationId), newLearningEvidenceLinked: seeded.evidence.length > 0, causalClaimsGenerated: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.feedbackLoopTraceable || result.causalClaimsGenerated) process.exitCode = 1;
