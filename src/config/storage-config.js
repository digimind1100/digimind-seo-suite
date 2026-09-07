export function getStorageConfig(environment = process.env) {
  const provider = String(environment.DIGIMIND_STORAGE_PROVIDER || 'csv').trim().toLowerCase();
  return {
    provider: provider === 'mongodb' ? 'mongodb' : 'csv',
    mongoUri: String(environment.MONGODB_URI || '').trim(),
    mongoDbName: String(environment.MONGODB_DB_NAME || 'digimind_seo_suite').trim()
  };
}
