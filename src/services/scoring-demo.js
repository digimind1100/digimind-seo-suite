import { ProspectService } from './prospect-service.js';
import { ProspectScoringService } from './prospect-scoring-service.js';

async function main() {
  const prospectService = new ProspectService();
  const scoringService = new ProspectScoringService();

  const listResult = await prospectService.listProspects();
  const scored = scoringService.scoreProspects(listResult.prospects);

  console.log(JSON.stringify(scored.map(({ prospect, score }) => ({
    domain: prospect.domain,
    category: prospect.category,
    priority: prospect.priority,
    status: prospect.status,
    ...score
  })), null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
