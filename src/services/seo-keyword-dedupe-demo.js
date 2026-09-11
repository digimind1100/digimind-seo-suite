import { createSeoDemoRuntime, seoContext } from '../seo/seo-intelligence-demo-runtime.js';

const runtime = await createSeoDemoRuntime('seo-keyword-dedupe-demo');
const market = (await runtime.seoIntelligenceService.createSearchMarket({ id: 'market-dedupe', countryCode: 'US', languageCode: 'en' }, seoContext)).market;
let keywordsCreated = 0;
let duplicatesPrevented = 0;
for (const keyword of ['CV Maker', ' cv   maker ', 'CV MAKER']) {
  try {
    await runtime.seoIntelligenceService.addKeyword({ keyword, marketId: market.id }, seoContext);
    keywordsCreated += 1;
  } catch {
    duplicatesPrevented += 1;
  }
}
const result = { keywordsCreated, duplicatesPrevented, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (keywordsCreated !== 1 || duplicatesPrevented !== 2) process.exitCode = 1;
