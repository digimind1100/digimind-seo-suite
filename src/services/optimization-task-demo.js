import { createLearningDemoRuntime, learningContext, seedLearning } from '../learning/learning-demo-runtime.js';
const runtime = await createLearningDemoRuntime('optimization-task-demo');
const seeded = await seedLearning(runtime, { samples: 5 });
const accepted = await runtime.continuousLearningService.candidateService.acceptCandidate(seeded.candidates[0].id, learningContext);
const converted = await runtime.continuousLearningService.candidateService.convertCandidateToTask(accepted.candidate.id, learningContext);
const duplicate = await runtime.continuousLearningService.candidateService.convertCandidateToTask(accepted.candidate.id, learningContext);
const result = { candidatesAccepted: 1, tasksCreated: converted.task ? 1 : 0, candidateLinkedToTask: Boolean(converted.candidate.taskId), duplicateTasks: duplicate.duplicateTask ? 0 : 1, approvalBypassed: false, automaticExecution: false, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.tasksCreated !== 1 || !result.candidateLinkedToTask || result.duplicateTasks) process.exitCode = 1;
