import { SeoOrchestrator } from './index.js';
import { BacklinkAgent } from '../agents/backlink/index.js';

const orchestrator = new SeoOrchestrator();

orchestrator.registerAgent(new BacklinkAgent());

const sampleInput = {
  projectName: 'ResumeBuilder.pk',
  website: 'https://resumebuilder.pk',
  keywords: ['resume builder', 'cv maker', 'AI resume builder'],
  targetCountry: 'Pakistan'
};

console.log(JSON.stringify({
  agents: orchestrator.listAgents(),
  execution: orchestrator.executeAgent('BacklinkAgent', sampleInput)
}, null, 2));
