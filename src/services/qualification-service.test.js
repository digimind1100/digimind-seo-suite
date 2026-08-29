import test from 'node:test';
import assert from 'node:assert/strict';
import { QualificationService } from './qualification-service.js';

test('QualificationService qualifies a strong guest post opportunity and tracks metadata', async () => {
  const service = new QualificationService({
    prospectService: {
      listProspects: async () => [],
      createProspect: async (prospect) => ({ success: true, prospect })
    }
  });

  const result = await service.qualifyOpportunity({
    id: 'opp-1',
    domain: 'www.example.com',
    url: 'https://example.com/blog/seo-tools-write-for-us',
    title: 'SEO tools write for us and guest post guidelines',
    snippet: 'A content site focused on SEO tools and guest post coverage for SaaS and digital marketing teams.',
    query: 'SEO tools write for us',
    queryCategory: 'guest_post',
    projectId: 'project-100'
  });

  assert.equal(result.decision, 'qualified');
  assert.ok(result.qualificationScore >= 70);
  assert.ok(result.reasons.length > 0);
  assert.equal(result.normalizedDomain, 'example.com');
  assert.equal(result.metadata.projectId, 'project-100');
});

test('QualificationService rejects obvious spam and duplicate opportunities', async () => {
  const prospectService = {
    createProspect: async (prospect) => ({ success: true, prospect }),
    listProspects: async () => [{ domain: 'example.com', websiteUrl: 'https://example.com' }]
  };
  const service = new QualificationService({ prospectService });

  const spamResult = await service.qualifyOpportunity({
    id: 'opp-2',
    domain: 'casino-offers.example',
    url: 'https://casino-offers.example/cheap-pills',
    title: 'Best casino deals and pills',
    snippet: 'Cheap pills and free casino bonuses for instant wins.',
    query: 'SEO tools directory',
    queryCategory: 'directory',
    projectId: 'project-100'
  });

  assert.equal(spamResult.decision, 'rejected');
  assert.ok(spamResult.spamRiskScore >= 6);

  const duplicateResult = await service.qualifyOpportunity({
    id: 'opp-3',
    domain: 'www.example.com',
    url: 'https://example.com/blog/seo-tools-write-for-us/',
    title: 'SEO tools write for us and guest post guidelines',
    snippet: 'A content site focused on SEO tools and guest post coverage for SaaS and digital marketing teams.',
    query: 'SEO tools write for us',
    queryCategory: 'guest_post',
    projectId: 'project-100'
  });

  assert.equal(duplicateResult.decision, 'rejected');
  assert.ok(duplicateResult.reasons.some((reason) => reason.toLowerCase().includes('duplicate')));
});

test('QualificationService can batch qualify opportunities and save only qualified prospects', async () => {
  const saved = [];
  const prospectService = {
    createProspect: async (prospect) => {
      saved.push(prospect);
      return { success: true, prospect };
    },
    listProspects: async () => []
  };

  const service = new QualificationService({ prospectService });
  const summary = await service.qualifyOpportunities([
    {
      id: 'opp-4',
      domain: 'www.resourcehub.example',
      url: 'https://resourcehub.example/marketing-toolkit',
      title: 'SEO resource page for marketing teams',
      snippet: 'Helpful resource page for SEO tools and digital marketing strategies.',
      query: 'SEO tools resources',
      queryCategory: 'resource_page',
      projectId: 'project-101'
    },
    {
      id: 'opp-5',
      domain: 'reddit.com',
      url: 'https://www.reddit.com/r/seo/',
      title: 'SEO discussion',
      snippet: 'Community discussion about SEO strategy and tools.',
      query: 'SEO tools community',
      queryCategory: 'competitor_discovery',
      projectId: 'project-101'
    },
    {
      id: 'opp-6',
      domain: 'spam.example',
      url: 'https://spam.example/pills',
      title: 'Pills and casino deals',
      snippet: 'Spammy content.',
      query: 'SEO tools directory',
      queryCategory: 'directory',
      projectId: 'project-101'
    }
  ], { projectId: 'project-101' });

  assert.equal(summary.summary.qualified, 1);
  assert.equal(summary.summary.review, 1);
  assert.equal(summary.summary.rejected, 1);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].category, 'resource_page');
  assert.equal(saved[0].projectId, undefined);
});
