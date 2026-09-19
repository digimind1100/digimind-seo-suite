import { createSeoImpactDemoRuntime, impactContext, otherImpactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

const runtime = await createSeoImpactDemoRuntime('impact-change-tracking-demo');
const seeded = await seedSeoImpact(runtime);
let crossProjectMappings = 0;
try {
  await runtime.seoImpactService.recordChange({ changeType: 'title_change', affectedEntities: [{ entityType: 'project_page', entityId: seeded.page.id }] }, otherImpactContext);
  crossProjectMappings += 1;
} catch {}
const grouped = await runtime.repositories.seoChanges.listForChangeSet(seeded.changeSet.id, { organizationId: impactContext.organizationId, projectId: impactContext.projectId });
const result = { changeRecorded: Boolean(seeded.change), changeSetCreated: Boolean(seeded.changeSet), changesGroupedCorrectly: grouped.length === 1, provenancePreserved: seeded.change.sourceType === 'worker' && Boolean(seeded.change.taskId && seeded.change.executionRecordId), affectedEntitiesLinked: seeded.change.affectedEntities.length >= 3, crossProjectMappings, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.changeRecorded || !result.changeSetCreated || !result.changesGroupedCorrectly || crossProjectMappings) process.exitCode = 1;
