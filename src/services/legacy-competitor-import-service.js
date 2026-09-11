import { normalizeDomain } from '../models/seo-intelligence.js';

export class LegacyCompetitorImportService {
  constructor({ projectRepository, competitorRepository } = {}) {
    this.projectRepository = projectRepository;
    this.competitorRepository = competitorRepository;
  }
  async dryRun({ organizationId, projectId } = {}) {
    const project = await this.projectRepository.findById(projectId);
    const report = { dryRun: true, writesPerformed: 0, totalRead: 0, valid: 0, duplicates: 0, wouldInsert: 0, wouldSkip: 0, warnings: [], errors: [] };
    if (!project || project.organizationId !== organizationId) {
      report.errors.push('Project not found.');
      return report;
    }
    const seen = new Set();
    const existing = await this.competitorRepository.list({ organizationId, projectId });
    const existingDomains = new Set(existing.map((item) => item.normalizedDomain));
    for (const value of project.competitors || []) {
      report.totalRead += 1;
      const normalizedDomain = normalizeDomain(value);
      if (!normalizedDomain) { report.wouldSkip += 1; continue; }
      report.valid += 1;
      if (seen.has(normalizedDomain) || existingDomains.has(normalizedDomain)) {
        report.duplicates += 1;
        report.wouldSkip += 1;
      } else {
        seen.add(normalizedDomain);
        report.wouldInsert += 1;
      }
    }
    if (report.duplicates > 0) report.warnings.push('Duplicate legacy competitors detected.');
    return report;
  }
}
