import { createSeoImpactDemoRuntime, impactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

const runtime = await createSeoImpactDemoRuntime('impact-timeline-demo');
const seeded = await seedSeoImpact(runtime);
await runtime.seoImpactService.evaluateImpact(seeded.change.id, impactContext);
const timeline = await runtime.seoImpactService.getTimeline(impactContext);
const entries = timeline.entries;
const result = { timelineBuilt: entries.length >= 3, chronological: entries.every((entry, index) => index === 0 || entry.occurredAt >= entries[index - 1].occurredAt), taskLinked: entries.some((entry) => entry.taskId), approvalLinked: entries.some((entry) => entry.approvalId), executionLinked: entries.some((entry) => entry.executionRecordId), changeLinked: entries.some((entry) => entry.changeId), observationLinked: entries.some((entry) => entry.observationId), duplicateTimelineEntries: timeline.duplicateTimelineEntries, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.timelineBuilt || !result.chronological || result.duplicateTimelineEntries) process.exitCode = 1;
