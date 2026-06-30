import { BacklinkAgent } from './index.js';

const sampleInput = {
  projectName: 'ResumeBuilder.pk',
  website: 'https://resumebuilder.pk',
  keywords: ['resume builder', 'cv maker', 'AI resume builder'],
  targetCountry: 'Pakistan',
  niche: 'resume writing and career tools',
  competitors: ['resumebuilder.com', 'zety.com']
};

const agent = new BacklinkAgent();
const result = agent.run(sampleInput);

console.log(JSON.stringify(result, null, 2));
