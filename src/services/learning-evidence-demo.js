import { createLearningDemoRuntime, learningContext, seedLearning } from '../learning/learning-demo-runtime.js';
const runtime = await createLearningDemoRuntime('learning-evidence-demo');
const seeded = await seedLearning(runtime, { samples: 1 });
const duplicate = await runtime.continuousLearningService.evidenceService.buildFromImpactObservation(seeded.observations[0].id, learningContext);
const e = seeded.evidence[0];
const result = { evidenceCreated: Boolean(e), impactObservationLinked: e.impactObservationId === seeded.observations[0].id, changeLinked: Boolean(e.changeId), provenancePreserved: Boolean(e.taskId && e.executionRecordId), evidenceTraceable: Boolean(e.metadata.trace.impactObservationId), duplicatesPrevented: duplicate.evidence.id === e.id, causalClaimsGenerated: e.causalAttribution === 'not_established' ? 0 : 1, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.evidenceCreated || !result.duplicatesPrevented || result.causalClaimsGenerated) process.exitCode = 1;
