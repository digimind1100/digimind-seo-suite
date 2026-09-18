import { technicalSeoConfig } from '../config/technical-seo.config.js';
import { normalizeDomain, normalizeSeoUrl } from './url-utils.js';

export class IndexabilityService {
  evaluate(snapshot) {
    const reasons = [];
    if (snapshot.statusCode < 200 || snapshot.statusCode >= 300) reasons.push('non_2xx_status');
    if (!snapshot.technicalSignals?.isHtml) reasons.push('non_html');
    if (snapshot.pageData?.robotsMeta?.noindex) reasons.push('robots_noindex');
    if (snapshot.technicalSignals?.redirected) reasons.push('redirected');
    return { indexable: reasons.length === 0, reasons };
  }
}

export class CanonicalAnalysisService {
  analyze(snapshot) {
    const canonical = snapshot.pageData?.canonicalUrl || '';
    const finalUrl = normalizeSeoUrl(snapshot.finalUrl);
    const present = Boolean(canonical);
    const canonicalDomain = present ? normalizeDomain(canonical) : '';
    const finalDomain = finalUrl ? normalizeDomain(finalUrl) : '';
    return {
      canonicalUrl: canonical,
      canonicalPresent: present,
      selfReferencing: present && canonical === finalUrl,
      canonicalInternal: present && canonicalDomain === finalDomain,
      canonicalExternal: present && canonicalDomain !== finalDomain,
      canonicalMismatch: present && canonical !== finalUrl
    };
  }
}

export class HeadingAnalysisService {
  analyze(snapshot) {
    const headings = snapshot.pageData?.headings || [];
    const h1Count = headings.filter((heading) => heading.level === 1).length;
    return { h1Count, hasH1: h1Count > 0, multipleH1: h1Count > 1, headingSequence: headings.map((heading) => heading.level), potentialHierarchyIssues: [] };
  }
}

export class MetadataAnalysisService {
  constructor({ config = technicalSeoConfig } = {}) { this.config = config; }
  analyze(snapshot) {
    const title = snapshot.pageData?.title || '';
    const metaDescription = snapshot.pageData?.metaDescription || '';
    return {
      title,
      titleLength: title.length,
      titleStatus: lengthStatus(title.length, this.config.titleMinLength, this.config.titleMaxLength),
      metaDescription,
      metaDescriptionLength: metaDescription.length,
      metaDescriptionStatus: lengthStatus(metaDescription.length, this.config.metaDescriptionMinLength, this.config.metaDescriptionMaxLength)
    };
  }
}

export function analyzeImages(snapshot) {
  const images = snapshot.pageData?.images || [];
  return {
    totalImages: images.length,
    imagesMissingAlt: images.filter((image) => image.alt === undefined || image.alt === null || image.alt === '').length,
    imagesWithEmptyAlt: images.filter((image) => Object.prototype.hasOwnProperty.call(image, 'alt') && image.alt === '').length,
    imagesWithAlt: images.filter((image) => image.alt && image.alt.trim()).length
  };
}

export function analyzeLinks(snapshot, knownTargetStatuses = {}) {
  const links = snapshot.pageData?.links || [];
  const internal = links.filter((link) => link.linkType === 'internal');
  const external = links.filter((link) => link.linkType === 'external');
  const brokenInternal = internal.filter((link) => knownTargetStatuses[link.normalizedUrl] >= 400);
  return {
    internalLinksOut: internal.length,
    externalLinksOut: external.length,
    uniqueInternalLinksOut: new Set(internal.map((link) => link.normalizedUrl)).size,
    uniqueExternalLinksOut: new Set(external.map((link) => link.normalizedUrl)).size,
    brokenInternalLinks: brokenInternal
  };
}

function lengthStatus(length, min, max) {
  if (length === 0) return 'missing';
  if (length < min) return 'short';
  if (length > max) return 'long';
  return 'ok';
}
