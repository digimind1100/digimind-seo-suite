import { createHash } from 'node:crypto';
import { createRobotsSnapshot } from '../models/site-intelligence.js';

export class RobotsPolicyService {
  parse(content = '') {
    const groups = [];
    const sitemaps = [];
    let current = null;
    let parserStatus = 'parsed';
    for (const rawLine of String(content || '').split(/\r?\n/)) {
      const line = rawLine.replace(/#.*/, '').trim();
      if (!line) continue;
      const [rawKey, ...rest] = line.split(':');
      const key = rawKey.trim().toLowerCase();
      const value = rest.join(':').trim();
      if (!key) continue;
      if (key === 'sitemap') {
        try { sitemaps.push(new URL(value).toString()); } catch { parserStatus = 'parsed_with_warnings'; }
        continue;
      }
      if (key === 'user-agent') {
        current = { userAgents: [value.toLowerCase()], rules: [] };
        groups.push(current);
        continue;
      }
      if (['allow', 'disallow'].includes(key)) {
        if (!current) {
          parserStatus = 'parsed_with_warnings';
          current = { userAgents: ['*'], rules: [] };
          groups.push(current);
        }
        current.rules.push({ directive: key, path: value });
      }
    }
    return { groups, declaredSitemaps: [...new Set(sitemaps)], parserStatus };
  }

  evaluate({ content = '', userAgent = '', url = '' } = {}) {
    const parsed = typeof content === 'string' ? this.parse(content) : content;
    const path = pathFor(url);
    const agent = String(userAgent || '').toLowerCase();
    const matching = parsed.groups.filter((group) => group.userAgents.some((item) => item === '*' || agent.includes(item)));
    const rules = (matching.length ? matching : parsed.groups.filter((group) => group.userAgents.includes('*'))).flatMap((group) => group.rules);
    const matched = rules.filter((rule) => rule.path === '' || path.startsWith(rule.path)).sort((a, b) => b.path.length - a.path.length)[0];
    const allowed = !matched || matched.directive === 'allow' || matched.path === '';
    return { allowed, userAgent, path, matchedRule: matched || null, parserStatus: parsed.parserStatus, declaredSitemaps: parsed.declaredSitemaps };
  }

  snapshotFromFetch(input = {}) {
    const parsed = this.parse(input.content || '');
    return createRobotsSnapshot({
      ...input,
      contentHash: input.contentHash || hash(input.content || ''),
      declaredSitemaps: parsed.declaredSitemaps,
      parserStatus: parsed.parserStatus,
      metadata: { ...(input.metadata || {}), rules: parsed.groups }
    });
  }
}

function pathFor(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname || '/'}${parsed.search || ''}`;
  } catch {
    return '/';
  }
}
function hash(content) { return createHash('sha256').update(String(content || '')).digest('hex'); }
