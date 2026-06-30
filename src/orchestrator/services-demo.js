import { SeoOrchestrator } from './index.js';
import { BacklinkAgent } from '../agents/backlink/index.js';
import { ProspectService } from '../services/prospect-service.js';

async function main() {
  const prospectService = new ProspectService();
  const orchestrator = new SeoOrchestrator({
    context: {
      services: {
        prospectService
      }
    }
  });

  orchestrator.registerAgent(new BacklinkAgent());

  const sampleInput = {
    projectName: 'ResumeBuilder.pk',
    website: 'https://resumebuilder.pk',
    keywords: ['resume builder', 'cv maker', 'AI resume builder'],
    targetCountry: 'Pakistan',
    niche: 'resume writing and career tools',
    competitors: ['resumebuilder.com', 'zety.com']
  };

  const result = await orchestrator.executeAgent('BacklinkAgent', sampleInput);
  const prospects = await prospectService.listProspects();

  console.log(JSON.stringify({
    agentOutput: result.output,
    savedProspects: prospects,
    duplicatePrevention: result.output.persistedProspects?.filter((item) => !item.success) || []
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
