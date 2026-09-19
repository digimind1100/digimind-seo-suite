import assert from 'node:assert/strict';
import test from 'node:test';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { MONGO_INDEX_DEFINITIONS } from '../storage/mongo-index-manager.js';
import { createSeoChange, createSeoImpactObservation } from '../models/seo-impact.js';
import { SeoImpactObservationProcessor } from './seo-impact-service.js';
import { createSeoImpactDemoRuntime, impactContext, otherImpactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

test('SeoChange model validates taxonomy, provenance, lifecycle transitions, and reversal relationships', async () => {
  assert.equal(createSeoChange({ organizationId: 'org', projectId: 'project', changeType: 'title_change', sourceType: 'worker', affectedEntities: [{ entityType: 'project_page', entityId: 'page' }] }).changeType, 'title_change');
  assert.throws(() => createSeoChange({ organizationId: 'org', projectId: 'project', changeType: 'made_up' }), /Unsupported SEO change type/);
  const runtime = await createSeoImpactDemoRuntime('seo-impact-model-test');
  const seeded = await seedSeoImpact(runtime);
  await assert.rejects(() => runtime.seoImpactService.updateChangeStatus(seeded.change.id, 'recorded', impactContext), /Invalid SEO change transition/);
  const reversal = (await runtime.seoImpactService.recordChange({ id: 'reversal', changeType: 'title_change', status: 'applied', appliedAt: '2026-09-15T00:00:00.000Z', sourceType: 'human', revertedChangeId: seeded.change.id, affectedEntities: [{ entityType: 'project_page', entityId: seeded.page.id }] }, impactContext)).change;
  assert.equal(reversal.revertedChangeId, seeded.change.id);
  assert.equal((await runtime.repositories.seoChanges.findById(seeded.change.id)).revertedByChangeId, reversal.id);
});

test('change set grouping and affected entities reject cross-project references', async () => {
  const runtime = await createSeoImpactDemoRuntime('seo-impact-reference-test');
  const seeded = await seedSeoImpact(runtime);
  const grouped = await runtime.repositories.seoChanges.listForChangeSet(seeded.changeSet.id, { organizationId: impactContext.organizationId, projectId: impactContext.projectId });
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].taskId, `${impactContext.projectId}-task`);
  await assert.rejects(() => runtime.seoImpactService.recordChange({ changeType: 'heading_change', affectedEntities: [{ entityType: 'project_page', entityId: seeded.page.id }] }, otherImpactContext), /Project page not found/);
});

test('baseline selection, observation windows, provider delay, and immature evidence are explicit', async () => {
  const runtime = await createSeoImpactDemoRuntime('seo-impact-window-test');
  const seeded = await seedSeoImpact(runtime);
  const windows = runtime.seoImpactService.windowService.resolve(seeded.change);
  assert.deepEqual(windows.baselineWindow, { baselineStart: '2026-08-27', baselineEnd: '2026-09-09' });
  assert.deepEqual(windows.observationWindow, { observationStart: '2026-09-11', observationEnd: '2026-09-24' });
  const baseline = await runtime.seoImpactService.baselineSelectionService.select(seeded.change, impactContext, { affectedEntityType: 'project_page', affectedEntityId: seeded.page.id, windows });
  assert.equal(baseline.selected, true);
  assert.equal(baseline.performanceRecordCount, 2);
  const immature = await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext, { providerDelayDays: 30 });
  assert.equal(immature.observation.status, 'waiting_for_data');
  assert.equal(immature.observation.evidenceStatus, 'partial');
});

test('impact observation comparison is zero safe, keeps ranking semantics, and never claims causality', async () => {
  const runtime = await createSeoImpactDemoRuntime('seo-impact-performance-test');
  const seeded = await seedSeoImpact(runtime);
  const evaluated = await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
  const comparison = evaluated.observation.comparison.performance;
  assert.equal(evaluated.observation.status, 'completed');
  assert.equal(evaluated.observation.causalAttribution, 'not_established');
  assert.equal(evaluated.observation.temporalAssociation, 'present');
  assert.equal(comparison.clicks.absolute, 18);
  assert.equal(comparison.impressions.absolute, 120);
  assert.equal(comparison.averagePosition.positionDirection, 'improved');
  assert.ok(comparison.averagePosition.positionDelta < 0);
  assert.equal(JSON.stringify(evaluated.observation).includes('NaN'), false);
  assert.equal(JSON.stringify(evaluated.observation).includes('Infinity'), false);
  const zero = createSeoImpactObservation({ organizationId: 'org', projectId: 'project', changeId: 'change', affectedEntityType: 'project_page', affectedEntityId: 'page', comparison: { clicks: { percent: null, baselineWasZero: true } }, causalAttribution: 'not_established' });
  assert.equal(zero.comparison.clicks.baselineWasZero, true);
});

test('technical, content, and SERP evidence reuse existing snapshots without creating new crawls or AI evidence', async () => {
  const runtime = await createSeoImpactDemoRuntime('seo-impact-state-test');
  const seeded = await seedSeoImpact(runtime);
  const technical = await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
  assert.equal(technical.observation.comparison.technical.available, true);
  assert.equal(technical.observation.comparison.technical.title.changed, true);
  assert.equal(technical.observation.beforeEvidence.serp.snapshotId, undefined);
  const contentChange = (await runtime.seoImpactService.recordChange({ id: 'content-state-change', changeType: 'content_update', status: 'applied', appliedAt: '2026-09-10T00:00:00.000Z', sourceType: 'human', affectedEntities: [{ entityType: 'content_item', entityId: seeded.content.id }] }, impactContext)).change;
  const content = await runtime.seoImpactService.evaluateImpact(contentChange.id, impactContext);
  assert.equal(content.observation.comparison.content.available, true);
  assert.equal(content.observation.comparison.content.wordCount.delta, 300);
  assert.equal(content.observation.metadata.noCausalClaims, true);
});

test('overlapping change detection exposes ids and does not invent confidence percentages', async () => {
  const runtime = await createSeoImpactDemoRuntime('seo-impact-overlap-test');
  const seeded = await seedSeoImpact(runtime);
  await runtime.seoImpactService.recordChange({ id: 'overlap-a', changeType: 'content_update', status: 'applied', appliedAt: '2026-09-11T00:00:00.000Z', sourceType: 'human', affectedEntities: [{ entityType: 'project_page', entityId: seeded.page.id }] }, impactContext);
  await runtime.seoImpactService.recordChange({ id: 'overlap-b', changeType: 'internal_link_change', status: 'applied', appliedAt: '2026-09-12T00:00:00.000Z', sourceType: 'worker', affectedEntities: [{ entityType: 'project_page', entityId: seeded.page.id }] }, impactContext);
  const evaluated = await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
  assert.equal(evaluated.observation.overlappingChangeCount, 2);
  assert.deepEqual(evaluated.observation.overlappingChangeIds.sort(), ['overlap-a', 'overlap-b']);
  assert.equal(evaluated.observation.metadata.confidencePercentageInvented, false);
});

test('timeline, summary, and entity history are bounded and link task approval execution change observation traceability', async () => {
  const runtime = await createSeoImpactDemoRuntime('seo-impact-timeline-test');
  const seeded = await seedSeoImpact(runtime);
  await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
  const timeline = await runtime.seoImpactService.getTimeline(impactContext);
  assert.equal(timeline.duplicateTimelineEntries, 0);
  assert.ok(timeline.entries.some((entry) => entry.taskId));
  assert.ok(timeline.entries.some((entry) => entry.approvalId));
  assert.ok(timeline.entries.some((entry) => entry.executionRecordId));
  assert.ok(timeline.entries.some((entry) => entry.observationId));
  const summary = await runtime.seoImpactService.getProjectImpactSummary(impactContext);
  assert.equal(summary.changeCount, 1);
  assert.equal(summary.impactObservationCount, 1);
  const history = await runtime.seoImpactService.getPageChangeHistory(seeded.page.id, impactContext);
  assert.equal(history.changes.length, 1);
  assert.equal(history.observations.length, 1);
});

test('observation idempotency, job processor behavior, and evidence-not-ready result are deterministic', async () => {
  const runtime = await createSeoImpactDemoRuntime('seo-impact-job-test');
  const seeded = await seedSeoImpact(runtime);
  const first = await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
  const second = await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
  assert.equal(first.observation.id, second.observation.id);
  assert.equal((await runtime.repositories.seoImpactObservations.listForChange(seeded.change.id, { organizationId: impactContext.organizationId, projectId: impactContext.projectId })).length, 1);
  const processor = new SeoImpactObservationProcessor({ impactService: runtime.seoImpactService });
  assert.ok(new JobProcessorRegistry({ processors: [processor] }).resolve({ jobType: 'impact_observation_evaluate' }));
  const result = await processor.process({ organizationId: impactContext.organizationId, projectId: impactContext.projectId, payload: { changeId: seeded.change.id } }, impactContext);
  assert.equal(result.causalAttribution, 'not_established');
  const waitingRuntime = await createSeoImpactDemoRuntime('seo-impact-job-waiting-test');
  const waitingSeed = await seedSeoImpact(waitingRuntime);
  const waiting = await new SeoImpactObservationProcessor({ impactService: waitingRuntime.seoImpactService }).process({ organizationId: impactContext.organizationId, projectId: impactContext.projectId, payload: { changeId: waitingSeed.change.id, providerDelayDays: 30 } }, impactContext);
  assert.equal(waiting.evidenceStatus, 'partial');
});

test('tenant isolation, storage parity, Mongo foundation, and empty states remain safe', async () => {
  const csv = await createSeoImpactDemoRuntime('seo-impact-parity-csv');
  const memory = await createSeoImpactDemoRuntime('seo-impact-parity-memory', { provider: 'mock-database' });
  const csvSeed = await seedSeoImpact(csv);
  const memorySeed = await seedSeoImpact(memory);
  await csv.seoImpactService.evaluateImpact(csvSeed.change.id, impactContext);
  await memory.seoImpactService.evaluateImpact(memorySeed.change.id, impactContext);
  assert.equal((await csv.repositories.seoChanges.countForProject(impactContext)), (await memory.repositories.seoChanges.countForProject(impactContext)));
  assert.equal((await csv.repositories.seoImpactObservations.countForProject(impactContext)), (await memory.repositories.seoImpactObservations.countForProject(impactContext)));
  await assert.rejects(() => csv.seoImpactService.getChange(csvSeed.change.id, otherImpactContext), /not found/i);
  assert.equal((await csv.seoImpactService.listChanges(otherImpactContext)).length, 0);
  assert.ok(MONGO_INDEX_DEFINITIONS.seo_changes);
  assert.ok(MONGO_INDEX_DEFINITIONS.seo_change_sets);
  assert.ok(MONGO_INDEX_DEFINITIONS.seo_impact_observations);
  const empty = await createSeoImpactDemoRuntime('seo-impact-empty-test');
  const summary = await empty.seoImpactService.getProjectImpactSummary(impactContext);
  assert.equal(summary.changeCount, 0);
  assert.equal(summary.impactObservationCount, 0);
});
