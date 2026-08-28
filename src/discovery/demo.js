import { OpportunityDiscoveryEngine } from './engine.js';

const engine = new OpportunityDiscoveryEngine();

const sampleInput = {
  projectName: 'ResumeBuilder.pk',
  website: 'https://resumebuilder.pk',
  niche: 'resume builder and career tools',
  targetCountry: 'Pakistan',
  keywords: ['resume builder', 'cv maker', 'AI resume builder'],
  competitors: ['resume.io', 'zety.com', 'novoresume.com']
};

const result = await engine.plan(sampleInput);

console.log(JSON.stringify(result, null, 2));
