import { normalizeKeyword } from '../models/seo-intelligence.js';

export class KeywordNormalizationService {
  normalize(keyword) {
    return normalizeKeyword(keyword);
  }
}
