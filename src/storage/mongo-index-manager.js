export const MONGO_INDEX_DEFINITIONS = {
  organizations: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { slug: 1 }, options: { unique: true } }
  ],
  users: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { email: 1 }, options: { unique: true } }
  ],
  external_identities: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { provider: 1, providerUserId: 1 }, options: { unique: true } },
    { key: { userId: 1 }, options: {} }
  ],
  organization_memberships: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, userId: 1 }, options: { unique: true } },
    { key: { organizationId: 1, role: 1 }, options: {} },
    { key: { userId: 1 }, options: {} }
  ],
  projects: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1 }, options: {} },
    { key: { organizationId: 1, status: 1 }, options: {} },
    { key: { organizationId: 1, domain: 1 }, options: { unique: true } }
  ],
  prospects: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1 }, options: {} },
    { key: { projectId: 1, domain: 1 }, options: {} },
    { key: { projectId: 1, status: 1 }, options: {} }
  ],
  tasks: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { projectId: 1, category: 1 }, options: {} },
    { key: { projectId: 1, createdAt: 1 }, options: {} }
  ],
  approvals: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { 'payload.taskId': 1 }, options: {} },
    { key: { projectId: 1, createdAt: 1 }, options: {} }
  ],
  execution_records: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, taskId: 1 }, options: {} },
    { key: { taskId: 1, attemptNumber: 1 }, options: {} },
    { key: { projectId: 1, executionStatus: 1 }, options: {} },
    { key: { projectId: 1, createdAt: 1 }, options: {} }
  ],
  operational_runs: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { projectId: 1, createdAt: -1 }, options: {} }
  ]
};

export class MongoIndexManager {
  constructor({ definitions = MONGO_INDEX_DEFINITIONS } = {}) {
    this.definitions = definitions;
  }

  listDefinitions() {
    return this.definitions;
  }

  async initialize(database) {
    const created = [];
    for (const [collectionName, indexes] of Object.entries(this.definitions)) {
      for (const definition of indexes) {
        await database.collection(collectionName).createIndex(definition.key, definition.options || {});
        created.push({ collectionName, key: definition.key, options: definition.options || {} });
      }
    }
    return { success: true, count: created.length, indexes: created };
  }
}
