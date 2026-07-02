import { ConfigService } from './config-service.js';
import { ProspectScoringService } from '../services/prospect-scoring-service.js';

async function main() {
  const configService = new ConfigService();
  const loadedConfigs = configService.loadAllConfig();
  const validation = configService.validateRequiredConfig();
  const scoringConfigResult = configService.getConfig('scoring');

  const scoringService = new ProspectScoringService({ scoring: scoringConfigResult.success ? scoringConfigResult.value : undefined });

  const scoredProspect = scoringService.scoreProspect({
    domain: 'example.com',
    category: 'guest post',
    priority: 'high',
    notes: 'Great fit' 
  });

  console.log(JSON.stringify({
    loadedConfigs: Object.keys(loadedConfigs),
    validation,
    scoringConfig: scoringConfigResult,
    scoredProspect
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
