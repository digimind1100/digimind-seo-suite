import { classifyUrl, normalizeSeoUrl } from './url-utils.js';

export class HtmlParser {
  parse() { throw new Error('HtmlParser.parse must be implemented.'); }
}

export class SimpleHtmlParser extends HtmlParser {
  parse(html = '', { pageUrl = '', projectDomain = '' } = {}) {
    const source = String(html || '');
    const title = textContent(firstMatch(source, /<title[^>]*>([\s\S]*?)<\/title>/i));
    const metaDescription = attrFromTag(findMeta(source, 'description'), 'content');
    const robotsMeta = parseRobotsMeta(attrFromTag(findMeta(source, 'robots'), 'content'));
    const canonicalHref = attrFromTag(firstMatch(source, /<link\b[^>]*rel=["'][^"']*canonical[^"']*["'][^>]*>/i), 'href');
    const canonicalUrl = canonicalHref ? normalizeSeoUrl(canonicalHref, pageUrl) : '';
    const htmlLang = attrFromTag(firstMatch(source, /<html\b[^>]*>/i), 'lang');
    const hasViewport = Boolean(findMeta(source, 'viewport'));
    const headings = [...source.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((match, index) => ({ level: Number(match[1]), text: textContent(match[2]), order: index + 1 }));
    const links = [...source.matchAll(/<a\b[^>]*>/gi)].map((match) => {
      const tag = match[0];
      const href = attrFromTag(tag, 'href');
      const bodyStart = match.index + tag.length;
      const bodyEnd = source.indexOf('</a>', bodyStart);
      const { linkType, normalizedUrl } = classifyUrl(href, pageUrl, projectDomain);
      return { href, normalizedUrl, linkType, anchorText: textContent(bodyEnd >= 0 ? source.slice(bodyStart, bodyEnd) : ''), rel: attrFromTag(tag, 'rel'), target: attrFromTag(tag, 'target') };
    });
    const images = [...source.matchAll(/<img\b[^>]*>/gi)].map((match) => ({ src: attrFromTag(match[0], 'src'), alt: attrFromTag(match[0], 'alt'), width: attrFromTag(match[0], 'width'), height: attrFromTag(match[0], 'height') }));
    const structuredData = [...source.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((match) => {
      try {
        const parsed = JSON.parse(match[1].trim());
        const values = Array.isArray(parsed) ? parsed : [parsed];
        return { types: values.map((item) => item?.['@type']).flat().filter(Boolean), validJson: true };
      } catch {
        return { types: [], validJson: false };
      }
    });
    return {
      title,
      metaDescription,
      canonicalUrl,
      robotsMeta,
      htmlLang,
      headings,
      links,
      images,
      structuredData,
      textLength: textContent(source.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')).length,
      htmlLength: source.length,
      hasViewport
    };
  }
}

function firstMatch(source, pattern) { return source.match(pattern)?.[0] || ''; }
function findMeta(source, name) {
  return [...source.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0]).find((tag) => attrFromTag(tag, 'name').toLowerCase() === name.toLowerCase()) || '';
}
export function attrFromTag(tag = '', name = '') {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return decodeHtml(tag.match(new RegExp(`${escaped}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] || '');
}
function textContent(value = '') { return decodeHtml(String(value).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()); }
function decodeHtml(value = '') {
  return String(value).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
function parseRobotsMeta(value = '') {
  const directives = String(value || '').toLowerCase().split(',').map((item) => item.trim()).filter(Boolean);
  return { raw: value, index: !directives.includes('noindex'), noindex: directives.includes('noindex'), follow: !directives.includes('nofollow'), nofollow: directives.includes('nofollow') };
}
