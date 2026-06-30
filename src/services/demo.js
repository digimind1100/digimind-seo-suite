import { ProspectService } from './prospect-service.js';

const service = new ProspectService();

async function main() {
  const results = [];

  try {
    const createdOne = await service.createProspect({
      websiteUrl: 'https://www.Example.com/path',
      category: 'guest posts',
      source: 'demo',
      status: 'new'
    });
    results.push({ step: 'create-1', ...createdOne });
  } catch (error) {
    results.push({ step: 'create-1', success: false, error: error.message });
  }

  try {
    const createdTwo = await service.createProspect({
      websiteUrl: 'example.org/',
      category: 'resource pages',
      source: 'demo',
      status: 'new'
    });
    results.push({ step: 'create-2', ...createdTwo });
  } catch (error) {
    results.push({ step: 'create-2', success: false, error: error.message });
  }

  try {
    await service.createProspect({
      websiteUrl: 'https://www.example.com/path',
      category: 'directories',
      source: 'demo',
      status: 'new'
    });
  } catch (error) {
    results.push({ step: 'duplicate', success: false, error: error.message });
  }

  try {
    await service.updateProspectStatus('example.org', 'invalid');
  } catch (error) {
    results.push({ step: 'invalid-status', success: false, error: error.message });
  }

  const listResult = await service.listProspects();
  results.push({ step: 'list', ...listResult });

  const updated = await service.updateProspectStatus('example.org', 'shortlisted');
  results.push({ step: 'update', ...updated });

  console.log(JSON.stringify(results, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
