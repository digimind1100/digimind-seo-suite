export class SearchProvider {
  constructor({ providerName } = {}) {
    this.providerName = providerName || 'SearchProvider';
  }

  isAvailable() {
    return false;
  }

  validateQuery() {
    throw new Error(`${this.providerName} must implement validateQuery(query).`);
  }

  search() {
    throw new Error(`${this.providerName} must implement search(query, options).`);
  }

  normalizeResults() {
    throw new Error(`${this.providerName} must implement normalizeResults(results).`);
  }
}
