import { technicalSeoConfig } from '../config/technical-seo.config.js';
import { analyzeImages } from './analysis-services.js';

export class TechnicalSeoRule {
  constructor({ ruleId, issueCode, category, defaultSeverity, title, description, predicate, evidence }) {
    Object.assign(this, { ruleId, issueCode, category, defaultSeverity, title, description, predicate, evidence });
  }
  applies() { return true; }
  evaluate(snapshot, context = {}) {
    if (!this.predicate(snapshot, context)) return null;
    return { issueCode: this.issueCode, category: this.category, severity: this.defaultSeverity, title: this.title, description: this.description, evidence: this.evidence?.(snapshot, context) || {} };
  }
}

export class TechnicalSeoRuleRegistry {
  constructor({ rules = initialTechnicalSeoRules() } = {}) { this.rules = []; rules.forEach((rule) => this.register(rule)); }
  register(rule) { if (!rule?.ruleId) throw new Error('Technical SEO rule must define ruleId.'); this.rules.push(rule); return rule; }
  list() { return [...this.rules]; }
  evaluate(snapshot, context = {}) { return this.rules.filter((rule) => rule.applies(snapshot, context)).map((rule) => rule.evaluate(snapshot, context)).filter(Boolean); }
}

export function initialTechnicalSeoRules(config = technicalSeoConfig) {
  const r = (rule) => new TechnicalSeoRule(rule);
  return [
    r({ ruleId: 'status-4xx', issueCode: 'PAGE_4XX', category: 'status', defaultSeverity: 'error', title: 'Page returns 4xx', description: 'The fetched page returned a client error status.', predicate: (s) => s.statusCode >= 400 && s.statusCode < 500, evidence: (s) => ({ statusCode: s.statusCode }) }),
    r({ ruleId: 'status-5xx', issueCode: 'PAGE_5XX', category: 'status', defaultSeverity: 'critical', title: 'Page returns 5xx', description: 'The fetched page returned a server error status.', predicate: (s) => s.statusCode >= 500, evidence: (s) => ({ statusCode: s.statusCode }) }),
    r({ ruleId: 'redirected-page', issueCode: 'REDIRECTED_PAGE', category: 'redirect', defaultSeverity: 'info', title: 'Page redirected', description: 'The requested page redirected before reaching the final URL.', predicate: (s) => s.technicalSignals.redirected, evidence: (s) => ({ redirectChain: s.redirectChain }) }),
    r({ ruleId: 'redirect-chain-long', issueCode: 'REDIRECT_CHAIN_LONG', category: 'redirect', defaultSeverity: 'warning', title: 'Redirect chain is long', description: 'The page redirect chain exceeds the configured limit.', predicate: (s) => (s.redirectChain || []).length > config.maxRedirectChain, evidence: (s) => ({ redirects: s.redirectChain.length, max: config.maxRedirectChain }) }),
    r({ ruleId: 'non-html', issueCode: 'NON_HTML_PAGE', category: 'content', defaultSeverity: 'info', title: 'Non-HTML page', description: 'The fetched target is not HTML content.', predicate: (s) => !s.technicalSignals.isHtml, evidence: (s) => ({ contentType: s.contentType }) }),
    r({ ruleId: 'missing-title', issueCode: 'NO_TITLE', category: 'metadata', defaultSeverity: 'error', title: 'Missing title', description: 'The page does not include a title element.', predicate: (s) => !s.pageData.title }),
    r({ ruleId: 'title-short', issueCode: 'TITLE_TOO_SHORT', category: 'metadata', defaultSeverity: 'warning', title: 'Title is short', description: 'The page title is shorter than the configured minimum.', predicate: (s) => Boolean(s.pageData.title) && s.pageData.title.length < config.titleMinLength, evidence: (s) => ({ length: s.pageData.title.length, min: config.titleMinLength }) }),
    r({ ruleId: 'title-long', issueCode: 'TITLE_TOO_LONG', category: 'metadata', defaultSeverity: 'warning', title: 'Title is long', description: 'The page title is longer than the configured maximum.', predicate: (s) => s.pageData.title.length > config.titleMaxLength, evidence: (s) => ({ length: s.pageData.title.length, max: config.titleMaxLength }) }),
    r({ ruleId: 'missing-meta-description', issueCode: 'NO_META_DESCRIPTION', category: 'metadata', defaultSeverity: 'warning', title: 'Missing meta description', description: 'The page does not include a meta description.', predicate: (s) => !s.pageData.metaDescription }),
    r({ ruleId: 'meta-description-short', issueCode: 'META_DESCRIPTION_TOO_SHORT', category: 'metadata', defaultSeverity: 'info', title: 'Meta description is short', description: 'The meta description is shorter than the configured minimum.', predicate: (s) => Boolean(s.pageData.metaDescription) && s.pageData.metaDescription.length < config.metaDescriptionMinLength, evidence: (s) => ({ length: s.pageData.metaDescription.length, min: config.metaDescriptionMinLength }) }),
    r({ ruleId: 'meta-description-long', issueCode: 'META_DESCRIPTION_TOO_LONG', category: 'metadata', defaultSeverity: 'warning', title: 'Meta description is long', description: 'The meta description is longer than the configured maximum.', predicate: (s) => s.pageData.metaDescription.length > config.metaDescriptionMaxLength, evidence: (s) => ({ length: s.pageData.metaDescription.length, max: config.metaDescriptionMaxLength }) }),
    r({ ruleId: 'missing-h1', issueCode: 'NO_H1', category: 'headings', defaultSeverity: 'warning', title: 'Missing H1', description: 'The page does not include an H1 heading.', predicate: (s) => !s.technicalSignals.hasH1 }),
    r({ ruleId: 'multiple-h1', issueCode: 'MULTIPLE_H1', category: 'headings', defaultSeverity: 'warning', title: 'Multiple H1 headings', description: 'The page includes more than one H1 heading.', predicate: (s) => s.technicalSignals.multipleH1, evidence: (s) => ({ h1Count: s.pageData.headings.filter((h) => h.level === 1).length }) }),
    r({ ruleId: 'missing-canonical', issueCode: 'NO_CANONICAL', category: 'canonical', defaultSeverity: 'warning', title: 'Missing canonical', description: 'The page does not include a canonical URL.', predicate: (s) => !s.technicalSignals.canonicalPresent }),
    r({ ruleId: 'external-canonical', issueCode: 'CANONICAL_EXTERNAL', category: 'canonical', defaultSeverity: 'warning', title: 'External canonical', description: 'The page canonical points to a different domain.', predicate: (s) => s.technicalSignals.canonicalExternal, evidence: (s) => ({ canonicalUrl: s.pageData.canonicalUrl }) }),
    r({ ruleId: 'canonical-mismatch', issueCode: 'CANONICAL_MISMATCH', category: 'canonical', defaultSeverity: 'info', title: 'Canonical mismatch', description: 'The canonical URL does not match the final URL.', predicate: (s) => s.technicalSignals.canonicalPresent && !s.technicalSignals.canonicalSelfReferencing && !s.technicalSignals.canonicalExternal, evidence: (s) => ({ canonicalUrl: s.pageData.canonicalUrl, finalUrl: s.finalUrl }) }),
    r({ ruleId: 'noindex', issueCode: 'NOINDEX_PAGE', category: 'indexability', defaultSeverity: 'warning', title: 'Noindex page', description: 'The page has a robots noindex directive.', predicate: (s) => s.technicalSignals.noindex }),
    r({ ruleId: 'missing-html-lang', issueCode: 'MISSING_HTML_LANG', category: 'language', defaultSeverity: 'info', title: 'Missing HTML lang', description: 'The html element is missing a lang attribute.', predicate: (s) => !s.pageData.htmlLang }),
    r({ ruleId: 'http-page', issueCode: 'HTTP_PAGE', category: 'security', defaultSeverity: 'warning', title: 'HTTP page', description: 'The final URL uses HTTP instead of HTTPS.', predicate: (s) => !s.technicalSignals.https }),
    r({ ruleId: 'missing-image-alt', issueCode: 'MISSING_IMAGE_ALT', category: 'images', defaultSeverity: 'warning', title: 'Image missing alt text', description: 'At least one image is missing alt text.', predicate: (s) => analyzeImages(s).imagesMissingAlt > 0, evidence: (s) => ({ imagesMissingAlt: analyzeImages(s).imagesMissingAlt }) }),
    r({ ruleId: 'broken-internal-link', issueCode: 'BROKEN_INTERNAL_LINK', category: 'links', defaultSeverity: 'error', title: 'Broken internal link', description: 'An internal link target has known failing fetch status.', predicate: (_s, c) => (c.brokenInternalLinks || []).length > 0, evidence: (_s, c) => ({ links: c.brokenInternalLinks }) })
  ];
}
