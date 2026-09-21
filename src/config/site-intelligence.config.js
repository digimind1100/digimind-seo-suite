export const siteIntelligenceConfig = {
  maxUrlsPerDiscoveryRun: 100,
  maxUrlsPerCrawlRun: 50,
  maxDepth: 2,
  allowedProtocols: ['http', 'https'],
  maxResponseBytes: 512000,
  fetchTimeoutMs: 8000,
  maxRedirects: 5,
  maxSitemapUrls: 500,
  maxSitemapDepth: 3,
  maxSitemapSources: 25,
  maxGraphNodes: 500,
  maxGraphEdges: 2000,
  maxReadLimit: 100,
  defaultUserAgent: 'DigiMindBot/0.1',
  coverageIncompleteStatuses: ['partial', 'limited', 'unknown']
};
