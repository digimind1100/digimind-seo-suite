import { MongoIndexManager, MONGO_INDEX_DEFINITIONS } from '../mongo-index-manager.js';

export const initialIndexesMigration = {
  id: '001-initial-indexes',
  description: 'Initialize DigiMind MongoDB collections and production indexes.',
  async up(database) {
    return new MongoIndexManager().initialize(database);
  },
  async verify(database) {
    const collections = Object.keys(MONGO_INDEX_DEFINITIONS);
    const results = [];
    for (const collectionName of collections) {
      const indexes = await database.collection(collectionName).indexes();
      results.push({ collectionName, indexCount: indexes.length });
    }
    return { success: true, collections: results };
  }
};
