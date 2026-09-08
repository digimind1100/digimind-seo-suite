import { parse } from 'node:url';
import { errorResponse } from './serializers/response.js';
import { notFound, toApiError } from './errors/api-error.js';

function splitPath(pathname) {
  return pathname.split('/').filter(Boolean);
}

function matchRoute(pattern, pathname) {
  const patternParts = splitPath(pattern);
  const pathParts = splitPath(pathname);
  if (patternParts.length !== pathParts.length) return null;

  const params = {};
  for (let index = 0; index < patternParts.length; index += 1) {
    const expected = patternParts[index];
    const actual = pathParts[index];
    if (expected.startsWith(':')) {
      params[expected.slice(1)] = decodeURIComponent(actual);
    } else if (expected !== actual) {
      return null;
    }
  }

  return params;
}

async function readBody(req) {
  if (!['POST', 'PATCH', 'PUT'].includes(req.method)) return {};
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const { validationError } = await import('./errors/api-error.js');
    throw validationError('Request body must be valid JSON.');
  }
}

async function runHandlers(handlers, req, res) {
  let index = -1;
  const dispatch = async (nextIndex) => {
    if (nextIndex <= index) throw new Error('next() called multiple times.');
    index = nextIndex;
    const handler = handlers[nextIndex];
    if (!handler) return;
    await handler(req, res, () => dispatch(nextIndex + 1));
  };
  await dispatch(0);
}

export class ApiRouter {
  constructor() {
    this.globalMiddleware = [];
    this.routes = [];
  }

  use(...handlers) {
    this.globalMiddleware.push(...handlers);
  }

  route(method, path, ...handlers) {
    this.routes.push({ method, path, handlers });
  }

  get(path, ...handlers) {
    this.route('GET', path, ...handlers);
  }

  post(path, ...handlers) {
    this.route('POST', path, ...handlers);
  }

  patch(path, ...handlers) {
    this.route('PATCH', path, ...handlers);
  }

  async handle(req, res) {
    const parsed = parse(req.url, true);
    req.path = parsed.pathname;
    req.query = parsed.query || {};
    req.params = {};

    try {
      req.body = await readBody(req);
      const route = this.routes.find((candidate) => candidate.method === req.method && matchRoute(candidate.path, req.path));
      if (!route) throw notFound();

      req.params = matchRoute(route.path, req.path) || {};
      await runHandlers([...this.globalMiddleware, ...route.handlers], req, res);
    } catch (error) {
      const apiError = toApiError(error);
      res.statusCode = apiError.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(errorResponse(apiError, req)));
    }
  }
}

export function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}
