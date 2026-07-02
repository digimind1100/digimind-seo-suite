import { scoringConfig } from '../config/scoring.config.js';

const HIGH_RELEVANCE_CATEGORIES = new Set([
  'guest_post',
  'resource_page',
  'competitor_backlink',
  'ai_directory',
  'startup_directory'
]);

const MEDIUM_RELEVANCE_CATEGORIES = new Set([
  'business_directory',
  'community',
  'profile'
]);

const HIGH_SPAM_RISK_CATEGORIES = new Set([
  'comment_spam',
  'pbn',
  'forum_spam',
  'link_farm'
]);

const HIGH_EASE_CATEGORIES = new Set([
  'ai_directory',
  'startup_directory',
  'business_directory',
  'profile'
]);

const HIGH_AUTHORITY_CATEGORIES = new Set([
  'guest_post',
  'resource_page',
  'competitor_backlink'
]);

function normalizeCategory(category) {
  const value = String(category || '').trim().toLowerCase();

  if (!value) {
    return 'general';
  }

  if (value.includes('guest') && value.includes('post')) {
    return 'guest_post';
  }

  if (value.includes('resource')) {
    return 'resource_page';
  }

  if (value.includes('competitor') || value.includes('backlink')) {
    return 'competitor_backlink';
  }

  if ((value.includes('ai') || value.includes('artificial')) && value.includes('directory')) {
    return 'ai_directory';
  }

  if (value.includes('startup') && value.includes('directory')) {
    return 'startup_directory';
  }

  if (value.includes('business') && value.includes('directory')) {
    return 'business_directory';
  }

  if (value.includes('community')) {
    return 'community';
  }

  if (value.includes('profile')) {
    return 'profile';
  }

  if (value.includes('comment') || value.includes('forum') || value.includes('pbn') || value.includes('link farm')) {
    return value.replace(/\s+/g, '_');
  }

  return value.replace(/\s+/g, '_');
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export class ProspectScoringService {
  constructor({ scoring = scoringConfig } = {}) {
    this.name = 'ProspectScoringService';
    this.scoringConfig = scoring;
  }

  scoreProspect(prospect) {
    if (!prospect || typeof prospect !== 'object' || Array.isArray(prospect)) {
      throw new Error('Prospect data must be an object.');
    }

    const category = normalizeCategory(prospect.category);
    const priority = normalizeCategory(prospect.priority);
    const notes = normalizeCategory(prospect.notes || '');

    const defaults = this.scoringConfig?.defaults || {};
    let relevanceScore = Number(defaults.relevanceScore ?? 3);

    if (HIGH_RELEVANCE_CATEGORIES.has(category)) {
      relevanceScore = 9;
    } else if (MEDIUM_RELEVANCE_CATEGORIES.has(category)) {
      relevanceScore = 6;
    } else if (category.includes('directory')) {
      relevanceScore = 5;
    }

    let authorityPotentialScore = Number(defaults.authorityPotentialScore ?? 4);
    if (HIGH_AUTHORITY_CATEGORIES.has(category)) {
      authorityPotentialScore = 8;
    } else if (category.includes('directory')) {
      authorityPotentialScore = 5;
    }

    let easeScore = Number(defaults.easeScore ?? 4);
    if (HIGH_EASE_CATEGORIES.has(category)) {
      easeScore = 8;
    } else if (category.includes('community')) {
      easeScore = 6;
    }

    let spamRiskScore = Number(defaults.spamRiskScore ?? 2);
    if (HIGH_SPAM_RISK_CATEGORIES.has(category)) {
      spamRiskScore = 9;
    } else if (category.includes('spam')) {
      spamRiskScore = 7;
    }

    const weights = this.scoringConfig?.weights || {};
    const boosts = this.scoringConfig?.boosts || {};

    if (priority === 'high') {
      relevanceScore = Math.min(10, relevanceScore + Number(boosts.highPriority ?? 1));
    }

    if (notes.includes('spam')) {
      spamRiskScore = Math.min(10, spamRiskScore + Number(boosts.spamPenalty ?? 2));
    }

    const finalPriorityScore = Math.round(
      (relevanceScore * Number(weights.relevance ?? 0.4)
        + authorityPotentialScore * Number(weights.authority ?? 0.25)
        + easeScore * Number(weights.ease ?? 0.2)
        + (10 - spamRiskScore) * Number(weights.spam ?? 0.15)) * 10
    );

    return {
      domain: prospect.domain || '',
      category,
      relevanceScore: clamp(relevanceScore, 0, 10),
      authorityPotentialScore: clamp(authorityPotentialScore, 0, 10),
      easeScore: clamp(easeScore, 0, 10),
      spamRiskScore: clamp(spamRiskScore, 0, 10),
      finalPriorityScore: clamp(finalPriorityScore, 0, 100)
    };
  }

  scoreProspects(prospects) {
    if (!Array.isArray(prospects)) {
      throw new Error('Prospects must be an array.');
    }

    return prospects
      .map((prospect) => ({
        prospect,
        score: this.scoreProspect(prospect)
      }))
      .sort((left, right) => right.score.finalPriorityScore - left.score.finalPriorityScore);
  }
}
