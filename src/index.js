import { BacklinkAgent } from './agents/backlink/index.js';
import { SeoOrchestrator } from './orchestrator/index.js';

const projectName = 'DigiMind SEO Suite';

export function start() {
  console.log(`${projectName} architecture layer is ready.`);

  const orchestrator = new SeoOrchestrator();
  orchestrator.registerAgent(new BacklinkAgent());

  console.log(`Registered agents: ${orchestrator.listAgents().map((agent) => agent.name).join(', ')}`);
}

start();
