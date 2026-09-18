import { MockPageFetchProvider } from '../technical-seo/page-fetch-provider.js';
import { classifyUrl, validateUrlSafety } from '../technical-seo/url-utils.js';

const provider = new MockPageFetchProvider({ fixtures: { 'https://example.com/redirect-private': { redirectChain: [{ from: 'https://example.com/redirect-private', to: 'http://127.0.0.1/private', statusCode: 302 }], finalUrl: 'http://127.0.0.1/private' }, 'https://example.com/large': { body: 'x'.repeat(1000), headers: { 'content-type': 'text/html' } } } });
const unsafe = ['http://localhost/', 'http://127.0.0.1/', 'http://192.168.1.1/', 'file:///tmp/a', 'ftp://example.com/file', 'http://[::1]/', 'http://169.254.1.1/'];
const privateNetworkBlocks = unsafe.filter((url) => !validateUrlSafety(url).safe).length;
const redirect = await provider.fetchPage({ url: 'https://example.com/redirect-private' });
const large = await provider.fetchPage({ url: 'https://example.com/large', maxBodyBytes: 10 });
const external = classifyUrl('https://external.example/path', 'https://example.com/', 'example.com');
const result = {
  unsafeTargetsBlocked: privateNetworkBlocks === unsafe.length && redirect.metadata.error?.startsWith('unsafe_redirect'),
  externalExpansionBlocked: external.linkType === 'external',
  privateNetworkBlocks,
  ssrfBypasses: unsafe.length - privateNetworkBlocks,
  maxBodyLimitRespected: large.body.length === 10 && large.metadata.bodyTruncated === true,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.unsafeTargetsBlocked || !result.externalExpansionBlocked || result.ssrfBypasses !== 0 || !result.maxBodyLimitRespected) process.exitCode = 1;
