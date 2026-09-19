import os from 'node:os';
import path from 'node:path';
import { createSeoImpactDemoRuntime, impactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';
import { SeoLearningEvidenceRepository, SeoLearningPatternRepository, SeoOptimizationCandidateRepository } from '../data/learning-repositories.js';
import { ContinuousLearningService } from '../services/learning-service.js';

export const learningContext = impactContext;

export async function createLearningDemoRuntime(name = 'learning-demo', { provider = 'csv' } = {}) {
  const runtime = await createSeoImpactDemoRuntime(name, { provider });
  const dir = path.join(os.tmpdir(), `digimind-${name}-learning-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
  runtime.repositories.seoLearningEvidence = provider === 'mock-database' ? runtime.repositories.seoLearningEvidence || runtime.repositories.seoLearningEvidence : new SeoLearningEvidenceRepository({ filePath: path.join(dir, 'seo-learning-evidence.csv') });
  runtime.repositories.seoLearningPatterns = provider === 'mock-database' ? runtime.repositories.seoLearningPatterns || runtime.repositories.seoLearningPatterns : new SeoLearningPatternRepository({ filePath: path.join(dir, 'seo-learning-patterns.csv') });
  runtime.repositories.seoOptimizationCandidates = provider === 'mock-database' ? runtime.repositories.seoOptimizationCandidates || runtime.repositories.seoOptimizationCandidates : new SeoOptimizationCandidateRepository({ filePath: path.join(dir, 'seo-optimization-candidates.csv') });
  if (provider === 'mock-database') {
    const { MockDatabaseStorageProvider } = await import('../storage/mock-database-storage-provider.js');
    const memory = new MockDatabaseStorageProvider();
    runtime.repositories.seoLearningEvidence = memory.getRepository('seoLearningEvidence');
    runtime.repositories.seoLearningPatterns = memory.getRepository('seoLearningPatterns');
    runtime.repositories.seoOptimizationCandidates = memory.getRepository('seoOptimizationCandidates');
  }
  runtime.continuousLearningService = new ContinuousLearningService({
    repositories: {
      evidenceRepository: runtime.repositories.seoLearningEvidence,
      patternRepository: runtime.repositories.seoLearningPatterns,
      candidateRepository: runtime.repositories.seoOptimizationCandidates,
      changeRepository: runtime.repositories.seoChanges,
      observationRepository: runtime.repositories.seoImpactObservations,
      performanceSignalRepository: runtime.repositories.searchPerformanceSignals,
      technicalIssueRepository: runtime.repositories.technicalSeoIssues,
      contentOpportunityRepository: runtime.repositories.contentOpportunities
    },
    auditService: runtime.auditService,
    domainEventService: runtime.domainEventService,
    taskService: runtime.taskService,
    clock: { now: () => new Date('2026-09-30T00:00:00.000Z'), isoNow: () => '2026-09-30T00:00:00.000Z' }
  });
  return runtime;
}

export async function seedLearning(runtime, { samples = 3, contradictory = false } = {}) {
  const seeded = await seedSeoImpact(runtime);
  const observations = [];
  const first = await runtime.seoImpactService.evaluateImpact(seeded.change.id, learningContext);
  observations.push(first.observation);
  for (let index = 1; index < samples; index += 1) {
    const change = (await runtime.seoImpactService.recordChange({ id: `learning-change-${index}`, changeType: 'title_change', status: 'applied', appliedAt: `2026-09-${10 + index}T00:00:00.000Z`, sourceType: 'human', metadata: { pageType: 'landing_page' }, affectedEntities: [{ entityType: 'project_page', entityId: seeded.page.id }] }, learningContext)).change;
    const result = await runtime.seoImpactService.evaluateImpact(change.id, learningContext, { observationStart: '2026-09-11', observationEnd: '2026-09-24', baselineStart: '2026-08-27', baselineEnd: '2026-09-09' });
    if (contradictory && index % 2 === 1) {
      await runtime.repositories.seoImpactObservations.updateStatus(result.observation.id, 'completed', { impactDirection: 'negative', comparison: { ...result.observation.comparison, performance: { ...result.observation.comparison.performance, clicks: { current: 1, baseline: 20, absolute: -19, percent: -95, baselineWasZero: false } } } }).catch(() => null);
      const updated = await runtime.repositories.seoImpactObservations.findById(result.observation.id);
      observations.push(updated || result.observation);
    } else {
      observations.push(result.observation);
    }
  }
  const evidence = [];
  for (const observation of observations) evidence.push((await runtime.continuousLearningService.evidenceService.buildFromImpactObservation(observation.id, learningContext)).evidence);
  const patterns = (await runtime.continuousLearningService.patternService.refreshProjectPatterns(learningContext)).patterns;
  const candidates = (await runtime.continuousLearningService.candidateService.scanProject(learningContext)).candidates;
  return { ...seeded, observations, evidence, patterns, candidates };
}
