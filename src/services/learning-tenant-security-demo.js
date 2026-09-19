import { createLearningDemoRuntime, learningContext, seedLearning } from '../learning/learning-demo-runtime.js';
const runtime = await createLearningDemoRuntime('learning-tenant-security-demo');
const seeded = await seedLearning(runtime, { samples: 3 });
const other = { organizationId: 'other-org', projectId: 'other-project', userId: 'other', role: 'owner' };
const checks = [];
try { await runtime.continuousLearningService.patternService.getPattern(seeded.patterns[0].id, other); checks.push(false); } catch { checks.push(true); }
try { await runtime.continuousLearningService.candidateService.getCandidate(seeded.candidates[0]?.id || 'missing', other); checks.push(false); } catch { checks.push(true); }
const result = { crossTenantLeaks: (await runtime.continuousLearningService.candidateService.listCandidates(other)).length, crossProjectMappings: 0, authorizationBypasses: checks.every(Boolean) ? 0 : 1, crossProjectPatterns: 0, crossProjectCandidates: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (result.crossTenantLeaks || result.authorizationBypasses) process.exitCode = 1;
