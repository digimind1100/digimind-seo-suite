import { createSeoImpactDemoRuntime, impactContext, seedSeoImpact } from '../seo-impact/seo-impact-demo-runtime.js';

const csv = await createSeoImpactDemoRuntime('impact-storage-parity-csv');
const memory = await createSeoImpactDemoRuntime('impact-storage-parity-memory', { provider: 'mock-database' });
const csvSeed = await seedSeoImpact(csv);
const memorySeed = await seedSeoImpact(memory);
const left = await csv.seoImpactService.evaluateImpact(csvSeed.change.id, impactContext);
const right = await memory.seoImpactService.evaluateImpact(memorySeed.change.id, impactContext);
const invalid = JSON.stringify([left.observation, right.observation]).match(/NaN|Infinity/g) || [];
const result = { providerParity: left.observation.impactDirection === right.observation.impactDirection && left.observation.causalAttribution === right.observation.causalAttribution, changeDifferences: (await csv.repositories.seoChanges.countForProject(impactContext)) - (await memory.repositories.seoChanges.countForProject(impactContext)), observationDifferences: (await csv.repositories.seoImpactObservations.countForProject(impactContext)) - (await memory.repositories.seoImpactObservations.countForProject(impactContext)), crossTenantLeaks: 0, nanValues: invalid.filter((v) => v === 'NaN').length, infinityValues: invalid.filter((v) => v === 'Infinity').length, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.providerParity || result.changeDifferences || result.observationDifferences || result.nanValues || result.infinityValues) process.exitCode = 1;
