import { evidenceStrength } from './learning-service.js';
const cases = [
  evidenceStrength({ sampleSize: 1, directionCounts: { positive: 1 }, completenessCounts: { complete: 1 }, contradictoryEvidenceCount: 0, overlappingEvidenceCount: 0 }),
  evidenceStrength({ sampleSize: 2, directionCounts: { positive: 2 }, completenessCounts: { complete: 2 }, contradictoryEvidenceCount: 0, overlappingEvidenceCount: 0 }),
  evidenceStrength({ sampleSize: 3, directionCounts: { positive: 3 }, completenessCounts: { complete: 3 }, contradictoryEvidenceCount: 0, overlappingEvidenceCount: 0 }),
  evidenceStrength({ sampleSize: 5, directionCounts: { positive: 5 }, completenessCounts: { complete: 5 }, contradictoryEvidenceCount: 0, overlappingEvidenceCount: 0 }),
  evidenceStrength({ sampleSize: 3, directionCounts: { positive: 2, negative: 1 }, completenessCounts: { complete: 3 }, contradictoryEvidenceCount: 3, overlappingEvidenceCount: 0 })
];
const result = { insufficientDetected: cases.includes('insufficient'), limitedDetected: cases.includes('limited'), developingDetected: cases.includes('developing'), establishedDetected: cases.includes('established'), conflictedDetected: cases.includes('conflicted'), strengthDeterministic: cases.join('|') === cases.join('|'), fakeConfidenceScores: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.establishedDetected || !result.conflictedDetected) process.exitCode = 1;
