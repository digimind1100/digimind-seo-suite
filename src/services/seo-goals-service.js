export class SeoGoalsService {
  constructor() {
    this.name = 'SeoGoalsService';
  }

  validateGoals(goals) {
    if (!goals || typeof goals !== 'object' || Array.isArray(goals)) {
      throw new Error('SEO goals must be an object.');
    }

    const requiredFields = ['targetCountry'];
    const missingFields = requiredFields.filter((field) => {
      const value = goals[field];
      return typeof value !== 'string' || value.trim() === '';
    });

    if (missingFields.length > 0) {
      throw new Error(`Missing required SEO goal fields: ${missingFields.join(', ')}`);
    }

    const positiveNumberFields = ['targetMonthlyTraffic', 'targetMonthlyBacklinks', 'targetAuthorityScore', 'timeframeMonths'];
    const invalidNumberFields = positiveNumberFields.filter((field) => {
      const value = goals[field];
      return typeof value !== 'number' || Number.isNaN(value) || value <= 0;
    });

    if (invalidNumberFields.length > 0) {
      throw new Error(`SEO goals must use positive numbers for: ${invalidNumberFields.join(', ')}`);
    }

    if (typeof goals.targetAuthorityScore === 'number' && (goals.targetAuthorityScore < 1 || goals.targetAuthorityScore > 100)) {
      throw new Error('targetAuthorityScore must be between 1 and 100.');
    }

    if (!Array.isArray(goals.targetKeywords)) {
      throw new Error('targetKeywords must be an array.');
    }

    return true;
  }

  normalizeGoals(goals) {
    this.validateGoals(goals);

    const normalizedKeywords = Array.isArray(goals.targetKeywords)
      ? goals.targetKeywords.map((keyword) => String(keyword).trim()).filter(Boolean)
      : [];

    return {
      targetMonthlyTraffic: Number(goals.targetMonthlyTraffic),
      targetMonthlyBacklinks: Number(goals.targetMonthlyBacklinks),
      targetAuthorityScore: Number(goals.targetAuthorityScore),
      targetKeywords: normalizedKeywords,
      targetCountry: String(goals.targetCountry).trim(),
      timeframeMonths: Number(goals.timeframeMonths)
    };
  }

  calculateMonthlyTargetSummary(goals) {
    const normalized = this.normalizeGoals(goals);

    return {
      trafficPerMonth: normalized.targetMonthlyTraffic,
      backlinksPerMonth: normalized.targetMonthlyBacklinks,
      authorityTarget: normalized.targetAuthorityScore,
      keywordsTargeted: normalized.targetKeywords.length,
      targetCountry: normalized.targetCountry,
      timeframeMonths: normalized.timeframeMonths,
      monthlyTargetSummary: {
        traffic: normalized.targetMonthlyTraffic,
        backlinks: normalized.targetMonthlyBacklinks,
        authority: normalized.targetAuthorityScore,
        timeframe: normalized.timeframeMonths
      }
    };
  }

  calculateWeeklyTargetBreakdown(goals) {
    const normalized = this.normalizeGoals(goals);
    const weeks = Math.max(1, Math.ceil(normalized.timeframeMonths * 4.33));

    return {
      timeframeMonths: normalized.timeframeMonths,
      weeks,
      weeklyTrafficTarget: Math.round(normalized.targetMonthlyTraffic / 4.33),
      weeklyBacklinkTarget: Math.round(normalized.targetMonthlyBacklinks / 4.33),
      weeklyAuthorityGain: Math.round(normalized.targetAuthorityScore / weeks)
    };
  }

  generateGoalStatus(goals) {
    const normalized = this.normalizeGoals(goals);

    return {
      status: 'planned',
      targetCountry: normalized.targetCountry,
      keywordsTargeted: normalized.targetKeywords.length,
      monthlyTargets: {
        traffic: normalized.targetMonthlyTraffic,
        backlinks: normalized.targetMonthlyBacklinks,
        authority: normalized.targetAuthorityScore
      },
      timeframeMonths: normalized.timeframeMonths
    };
  }
}
