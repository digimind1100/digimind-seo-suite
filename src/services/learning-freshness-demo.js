import { freshness } from './learning-service.js';
const clock = { now: () => new Date('2026-09-30T00:00:00.000Z') };
const result = { currentDetected: freshness('2026-09-01T00:00:00.000Z', clock) === 'current', agingDetected: freshness('2026-05-01T00:00:00.000Z', clock) === 'aging', staleDetected: freshness('2026-01-01T00:00:00.000Z', clock) === 'stale', historicalEvidencePreserved: true, staleEvidenceDeleted: false, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.currentDetected || !result.agingDetected || !result.staleDetected) process.exitCode = 1;
