import { canTransitionOpportunity } from '../models/opportunities.js';

export class OpportunityLifecycleService {
  transition(opportunity, toStatus, metadata = {}) {
    if (!canTransitionOpportunity(opportunity.status, toStatus)) throw new Error(`Invalid opportunity transition: ${opportunity.status} -> ${toStatus}`);
    const event = { from: opportunity.status, to: toStatus, at: metadata.at || new Date().toISOString(), actorUserId: metadata.actorUserId || '', reason: metadata.reason || '' };
    return {
      status: toStatus,
      taskId: metadata.taskId || opportunity.taskId || '',
      recurrenceOfOpportunityId: metadata.recurrenceOfOpportunityId || opportunity.recurrenceOfOpportunityId || '',
      metadata: { ...(opportunity.metadata || {}), ...(metadata.patch || {}), lifecycleHistory: [...(opportunity.metadata?.lifecycleHistory || []), event] }
    };
  }
}
