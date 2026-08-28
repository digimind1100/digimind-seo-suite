import { SearchProvider } from './search-provider.js';

const ALLOWED_MODES = ['mock', 'live', 'standard'];

function getEnvironmentValue(name) {
  return typeof process !== 'undefined' && process.env ? process.env[name] || '' : '';
}

function normalizeMode(mode) {
  const value = String(mode || 'mock').trim().toLowerCase();
  return ALLOWED_MODES.includes(value) ? value : 'mock';
}

function extractItems(results) {
  if (Array.isArray(results)) {
    return results;
  }

  if (Array.isArray(results?.items)) {
    return results.items;
  }

  if (Array.isArray(results?.tasks)) {
    return results.tasks.flatMap((task) => (Array.isArray(task.result) ? task.result.flatMap((result) => result.items || []) : []));
  }

  return [];
}

function getApiItems(response) {
  return Array.isArray(response?.tasks)
    ? response.tasks.flatMap((task) => Array.isArray(task.result)
      ? task.result.flatMap((result) => Array.isArray(result.items) ? result.items : [])
      : [])
    : [];
}

export class DataForSeoSearchProvider extends SearchProvider {
  constructor({ login, password, mode } = {}) {
    super({ providerName: 'DataForSeoSearchProvider' });
    this.login = login ?? getEnvironmentValue('DATAFORSEO_LOGIN');
    this.password = password ?? getEnvironmentValue('DATAFORSEO_PASSWORD');
    this.mode = normalizeMode(mode ?? (getEnvironmentValue('DATAFORSEO_MODE') || 'mock'));
    this.requests = 0;
    this.resultsReturned = 0;
    this.estimatedCost = 0;
    this.metadata = {
      query: '',
      apiStatus: 'not_requested',
        durationMs: 0,
        diagnostics: null
    };
  }

  isAvailable() {
    return this.mode === 'mock' || Boolean(this.login && this.password);
  }

  getAvailabilityError() {
    if (this.mode !== 'mock' && (!this.login || !this.password)) {
      return `DataForSEO configuration error: DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD are required for ${this.mode} mode.`;
    }

    return null;
  }

  validateQuery(query) {
    if (typeof query !== 'string' || query.trim() === '') {
      throw new Error('DataForSEO search query must be a non-empty string.');
    }

    return true;
  }

  search(query, options = {}) {
    this.validateQuery(query);
    this.requests += 1;
    const startedAt = Date.now();
    const searchOptions = {
      location: options.location || 'Global',
        locationCode: Number(options.locationCode || 2840),
      language: options.language || 'en',
      searchEngine: options.searchEngine || 'google',
      device: options.device || 'desktop',
      depth: Number(options.depth) || 10
    };
    this.metadata = { query: query.trim(), apiStatus: 'pending', durationMs: 0, diagnostics: null };

    if (this.getAvailabilityError()) {
      this.metadata.apiStatus = 'configuration_error';
      this.metadata.durationMs = Date.now() - startedAt;
      throw new Error(this.getAvailabilityError());
    }

    if (this.mode !== 'mock') {
      return this.searchLive(query.trim(), searchOptions, startedAt);
    }

    const normalizedQuery = query.trim();
    const location = searchOptions.location;
    const language = searchOptions.language;
    const querySeed = normalizedQuery.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'seo';

    const results = [
      {
        title: `${normalizedQuery} resource guide`,
        url: `https://dataforseo.example/resources/${querySeed}`,
        description: `A deterministic DataForSEO-style result for ${normalizedQuery}.`,
        rank_group: 1,
        query: normalizedQuery,
        search_engine: searchOptions.searchEngine,
        location,
        language
      },
      {
        title: `${normalizedQuery} industry directory`,
        url: `https://directory.example/dataforseo/${querySeed}`,
        description: `A directory result related to ${normalizedQuery}.`,
        rank_group: 2,
        query: normalizedQuery,
        search_engine: searchOptions.searchEngine,
        location,
        language
      }
    ];

    this.metadata = {
      query: normalizedQuery,
      apiStatus: 'mock_success',
      durationMs: Date.now() - startedAt
    };
    return results;
  }

  async searchLive(query, options, startedAt) {
    const endpoint = `https://api.dataforseo.com/v3/serp/${encodeURIComponent(options.searchEngine)}/organic/live/advanced`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          authorization: `Basic ${Buffer.from(`${this.login}:${this.password}`).toString('base64')}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify([{
          keyword: query,
          location_code: options.locationCode,
          language_code: options.language,
          device: options.device,
          depth: options.depth
        }]),
        signal: controller.signal
      });

      if (!response.ok) {
        this.metadata.apiStatus = response.status === 401 || response.status === 403 ? 'invalid_credentials' : `http_error_${response.status}`;
          let payload = null;
          try {
            payload = await response.json();
          } catch {
            payload = null;
          }
          const task = payload?.tasks?.[0] || {};
          this.metadata.diagnostics = {
          httpStatus: response.status,
            topLevelStatusCode: payload?.status_code ?? null,
            topLevelStatusMessage: payload?.status_message ?? null,
            taskStatusCode: task.status_code ?? null,
            taskStatusMessage: task.status_message ?? null,
            taskCost: task.cost ?? null,
            tasksCount: payload?.tasks_count ?? null,
            tasksError: payload?.tasks_error ?? null
        };
        throw this.createDiagnosticError(`DataForSEO HTTP request failed with status ${response.status}.`, this.metadata.diagnostics);
      }

      let payload;
      try {
        payload = await response.json();
      } catch {
        this.metadata.apiStatus = 'malformed_response';
        throw new Error('DataForSEO returned a malformed response.');
      }

      if (!payload || typeof payload !== 'object' || !Array.isArray(payload.tasks)) {
        this.metadata.apiStatus = 'malformed_response';
        throw new Error('DataForSEO returned an unexpected response shape.');
      }

      const task = payload.tasks[0] || {};
      const taskResult = Array.isArray(task.result) ? task.result[0] || {} : {};
      this.metadata.diagnostics = {
        httpStatus: response.status,
        topLevelStatusCode: payload.status_code ?? null,
        topLevelStatusMessage: payload.status_message ?? null,
        taskStatusCode: task.status_code ?? null,
        taskStatusMessage: task.status_message ?? null,
        taskCost: task.cost ?? taskResult.cost ?? null,
        tasksCount: payload.tasks_count ?? null,
        tasksError: payload.tasks_error ?? null
      };
      const apiError = payload.status_code && payload.status_code !== 20000
        || payload.tasks.some((candidate) => candidate.status_code && candidate.status_code !== 20000);
      if (apiError) {
        this.metadata.apiStatus = 'api_error';
        throw this.createDiagnosticError('DataForSEO API returned an error.', this.metadata.diagnostics);
      }

      const taskCost = Number(task.cost ?? taskResult.cost);
      this.estimatedCost = Number.isFinite(taskCost) ? taskCost : 0;
      this.metadata.apiStatus = getApiItems(payload).length > 0 ? 'success' : 'empty_results';
      return getApiItems(payload).map((item) => ({
        ...item,
        query,
        searchEngine: options.searchEngine,
        location: options.location,
        language: options.language
      }));
    } catch (error) {
      if (error.name === 'AbortError') {
        this.metadata.apiStatus = 'timeout';
        throw new Error('DataForSEO request timed out.');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      this.metadata.durationMs = Date.now() - startedAt;
    }
  }

  createDiagnosticError(message, diagnostics) {
    const error = new Error(message);
    error.code = 'DATAFORSEO_REQUEST_FAILED';
    error.diagnostics = { ...diagnostics };
    return error;
  }

  normalizeResults(results) {
    const items = extractItems(results);
    const normalized = items.flatMap((item, index) => {
      if (item.type && item.type !== 'organic') {
        return [];
      }

      const url = String(item.url || item.link || '').trim();
      let parsedUrl = null;
      try {
        parsedUrl = url ? new URL(url) : null;
      } catch {
        return [];
      }
      return {
        title: String(item.title || '').trim(),
        url,
        domain: parsedUrl?.hostname?.toLowerCase() || '',
        snippet: String(item.snippet || item.description || '').trim(),
        position: Number(item.position || item.rank_group || item.rank_absolute) || index + 1,
        source: this.providerName,
        query: String(item.query || '').trim(),
        searchEngine: String(item.searchEngine || item.search_engine || 'google').trim(),
        location: String(item.location || 'Global').trim(),
        language: String(item.language || 'English').trim()
      };
    });
    this.resultsReturned += normalized.length;
    return normalized;
  }

  getMetadata() {
    return {
      provider: this.providerName,
      mode: this.mode,
      query: this.metadata.query,
      requests: this.requests,
      resultsReturned: this.resultsReturned,
      apiStatus: this.metadata.apiStatus,
      estimatedCost: this.mode === 'mock' ? 0 : this.estimatedCost,
      durationMs: this.metadata.durationMs,
      diagnostics: this.metadata.diagnostics
    };
  }
}
