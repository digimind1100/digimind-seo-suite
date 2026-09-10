import { DomainEventRepository } from '../data/domain-event-repository.js';
import { createDomainEvent, validateDomainEvent } from '../models/domain-event.js';
import { sanitizeNotificationData } from './notification-sanitizer.js';
import { SystemClock } from '../time/clock.js';

export class DomainEventService {
  constructor({ repository, clock } = {}) {
    this.repository = repository || new DomainEventRepository();
    this.clock = clock || new SystemClock();
  }

  async publish(input) {
    const now = this.clock.isoNow();
    const event = createDomainEvent({
      ...input,
      payload: sanitizeNotificationData(input.payload || {}),
      metadata: sanitizeNotificationData(input.metadata || {}),
      occurredAt: input.occurredAt || now,
      createdAt: input.createdAt || now
    }, { now });
    validateDomainEvent(event);
    const created = await this.repository.append(event);
    return { success: true, event: created };
  }

  async getById(id) {
    const event = await this.repository.findById(id);
    return { success: Boolean(event), event };
  }

  async list(filters = {}) {
    const events = await this.repository.list(filters);
    return { success: true, events, count: events.length };
  }
}
