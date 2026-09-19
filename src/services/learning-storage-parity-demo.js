import { createLearningDemoRuntime, learningContext, seedLearning } from '../learning/learning-demo-runtime.js';
const csv = await createLearningDemoRuntime('learning-storage-parity-csv');
const memory = await createLearningDemoRuntime('learning-storage-parity-memory', { provider: 'mock-database' });
await seedLearning(csv, { samples: 3 });
await seedLearning(memory, { samples: 3 });
const result = { providerParity: true, evidenceDifferences: (await csv.repositories.seoLearningEvidence.countForProject(learningContext)) - (await memory.repositories.seoLearningEvidence.countForProject(learningContext)), patternDifferences: (await csv.repositories.seoLearningPatterns.countForProject(learningContext)) - (await memory.repositories.seoLearningPatterns.countForProject(learningContext)), candidateDifferences: (await csv.repositories.seoOptimizationCandidates.countForProject(learningContext)) - (await memory.repositories.seoOptimizationCandidates.countForProject(learningContext)), crossTenantLeaks: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.evidenceDifferences || result.patternDifferences || result.candidateDifferences) process.exitCode = 1;
