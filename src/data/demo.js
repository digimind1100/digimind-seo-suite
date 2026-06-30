import { ProspectRepository } from './prospect-repository.js';

const repository = new ProspectRepository();

async function main() {
  const sampleProspects = [
    {
      domain: 'resumewriter.com',
      websiteUrl: 'https://resumewriter.com',
      category: 'guest posts',
      source: 'planning',
      contactEmail: 'contact@resumewriter.com',
      contactPage: '/contact',
      targetPage: '/blog',
      anchorText: 'resume writing tips',
      priority: 'high',
      status: 'new',
      notes: 'Strong editorial fit'
    },
    {
      domain: 'careerboost.io',
      websiteUrl: 'https://careerboost.io',
      category: 'resource pages',
      source: 'planning',
      contactEmail: 'hello@careerboost.io',
      contactPage: '/about',
      targetPage: '/resources',
      anchorText: 'AI resume builder',
      priority: 'medium',
      status: 'new',
      notes: 'Useful resource page opportunity'
    },
    {
      domain: 'jobscan.co',
      websiteUrl: 'https://jobscan.co',
      category: 'directories',
      source: 'planning',
      contactEmail: 'team@jobscan.co',
      contactPage: '/contact',
      targetPage: '/tools',
      anchorText: 'resume builder',
      priority: 'high',
      status: 'new',
      notes: 'Good fit for tool listing'
    }
  ];

  console.log('Creating sample prospects...');

  for (const prospect of sampleProspects) {
    try {
      const created = await repository.createProspect(prospect);
      console.log(`Created prospect: ${created.domain}`);
    } catch (error) {
      console.log(`Duplicate or failed: ${error.message}`);
    }
  }

  try {
    await repository.createProspect({
      domain: 'resumewriter.com',
      websiteUrl: 'https://resumewriter.com',
      category: 'guest posts',
      source: 'planning'
    });
  } catch (error) {
    console.log(`Duplicate prevention: ${error.message}`);
  }

  const prospects = await repository.listProspects();
  console.log('Saved prospects:');
  console.log(JSON.stringify(prospects, null, 2));

  const updated = await repository.updateProspectStatus('careerboost.io', 'shortlisted');
  console.log(`Updated prospect status: ${updated.domain} -> ${updated.status}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
