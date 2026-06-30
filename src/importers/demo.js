import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SeedImporter } from './seed-importer.js';
import { ProspectService } from '../services/prospect-service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const prospectService = new ProspectService();
  const importer = new SeedImporter({
    prospectService,
    filePath: path.join(__dirname, '../../data/seed-prospects.csv')
  });

  const summary = await importer.importFromFile();
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
