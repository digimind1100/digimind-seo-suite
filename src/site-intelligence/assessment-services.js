import { createCrawlabilityAssessment, createIndexabilityAssessment } from '../models/site-intelligence.js';

export class CrawlabilityAssessmentService {
  evaluate({ url = '', inScope = true, safety = { safe: true }, robots = null, fetchResult = null, userAgent = '' } = {}) {
    if (!inScope) return createCrawlabilityAssessment({ state: 'out_of_scope', userAgent, evidence: { url } });
    if (!safety.safe) return createCrawlabilityAssessment({ state: 'unsupported', userAgent, evidence: { reason: safety.reason } });
    if (robots && robots.allowed === false) return createCrawlabilityAssessment({ state: 'blocked_by_robots', userAgent, evidence: { matchedRule: robots.matchedRule } });
    if (fetchResult?.metadata?.error) return createCrawlabilityAssessment({ state: 'fetch_failed', userAgent, evidence: { error: fetchResult.metadata.error } });
    if (!fetchResult) return createCrawlabilityAssessment({ state: 'unknown', userAgent, evidence: {} });
    return createCrawlabilityAssessment({ state: 'crawlable', userAgent, evidence: { statusCode: fetchResult.statusCode } });
  }
}

export class IndexabilityAssessmentService {
  evaluate({ snapshot = null, crawlability = null } = {}) {
    if (!snapshot) return createIndexabilityAssessment({ state: crawlability?.state === 'blocked_by_robots' ? 'blocked_or_unverifiable' : 'unknown', evidence: { crawlability } });
    const status = Number(snapshot.statusCode || 0);
    const reasons = [];
    let state = 'indexable';
    if (status >= 300 && status < 400 || snapshot.technicalSignals?.redirected) state = 'redirected';
    else if (status === 404) state = 'not_found';
    else if (status === 410) state = 'gone';
    else if (status >= 500) state = 'server_error';
    else if (snapshot.pageData?.robotsMeta?.noindex || snapshot.technicalSignals?.noindex) state = 'noindex';
    else if (snapshot.pageData?.canonicalUrl && snapshot.pageData.canonicalUrl !== snapshot.finalUrl) state = 'canonicalized_elsewhere';
    else if (status < 200 || status >= 300 || !snapshot.technicalSignals?.isHtml) state = 'unknown';
    if (state !== 'indexable') reasons.push(state);
    return createIndexabilityAssessment({ state, reasons, evidence: { statusCode: status, canonicalUrl: snapshot.pageData?.canonicalUrl || '', robotsMeta: snapshot.pageData?.robotsMeta || {}, crawlability } });
  }
}
