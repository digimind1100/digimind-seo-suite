export class OpportunityFingerprintService {
  fingerprint(candidate = {}) {
    return [
      candidate.organizationId,
      candidate.projectId,
      candidate.category,
      candidate.opportunityType,
      candidate.primaryEntityType,
      candidate.primaryEntityId,
      candidate.actionConcept || candidate.opportunityType
    ].map((value) => String(value || '').trim().toLowerCase()).join('|');
  }
}
