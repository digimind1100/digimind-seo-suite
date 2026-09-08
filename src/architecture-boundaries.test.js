import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

async function listJavaScriptFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listJavaScriptFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(fullPath);
    }
  }

  return files;
}

function relative(filePath) {
  return path.relative(ROOT, filePath).replace(/\\/g, '/');
}

function isProductionSource(filePath) {
  const file = relative(filePath);
  return !file.endsWith('.test.js')
    && !file.endsWith('-demo.js')
    && !file.endsWith('-fixtures.js')
    && !file.includes('/demo-')
    && !file.includes('/fixtures/')
    && !file.includes('/test-client.js');
}

async function filesUnder(...segments) {
  return (await listJavaScriptFiles(path.join(ROOT, ...segments))).filter(isProductionSource);
}

async function read(filePath) {
  return readFile(filePath, 'utf8');
}

test('domain services do not import replaceable vendor or HTTP adapters', async () => {
  const files = await filesUnder('src', 'services');
  const forbidden = [
    'mongodb',
    'mongo-storage-provider',
    'mongodb-repositories',
    'dataforseo-search-provider',
    'DevelopmentAuthenticationProvider',
    'development-authentication-provider',
    '@clerk',
    'ClerkAuthenticationProvider',
    'clerk-authentication-provider',
    'express',
    '../api/',
    '../storage/'
  ];

  const violations = [];
  for (const filePath of files) {
    const content = await read(filePath);
    for (const token of forbidden) {
      if (content.includes(token)) {
        violations.push(`${relative(filePath)} -> ${token}`);
      }
    }
  }

  assert.deepEqual(violations, []);
});

test('search discovery core depends on provider registry, not DataForSEO adapter', async () => {
  const content = await read(path.join(ROOT, 'src', 'discovery', 'engine.js'));

  assert.match(content, /SearchProviderRegistry/);
  assert.doesNotMatch(content, /DataForSeo|dataforseo|DATAFORSEO/);
});

test('API app is authentication-provider neutral and dev auth is selected only by bootstrap or fixtures', async () => {
  const app = await read(path.join(ROOT, 'src', 'api', 'app.js'));
  const allowedDevAuthFiles = new Set([
    'src/api/auth/development-authentication-provider.js',
    'src/api/auth/authentication-provider-factory.js',
    'src/api/server.js',
    'src/api/fixtures/demo-api-fixtures.js'
  ]);
  const files = await filesUnder('src', 'api');
  const violations = [];

  assert.doesNotMatch(app, /DevelopmentAuthenticationProvider|development-authentication-provider/);
  assert.doesNotMatch(app, /process\.env/);

  for (const filePath of files) {
    const file = relative(filePath);
    const content = await read(filePath);
    if (!allowedDevAuthFiles.has(file) && /DevelopmentAuthenticationProvider|development-authentication-provider/.test(content)) {
      violations.push(file);
    }
  }

  assert.deepEqual(violations, []);
});

test('Clerk SDK stays inside Clerk auth adapter infrastructure', async () => {
  const allowedClerkFiles = new Set([
    'src/api/auth/clerk-authentication-provider.js',
    'src/api/auth/authentication-provider-factory.js'
  ]);
  const files = await filesUnder('src');
  const violations = [];

  for (const filePath of files) {
    const file = relative(filePath);
    const content = await read(filePath);
    if (!allowedClerkFiles.has(file) && /@clerk|ClerkAuthenticationProvider|clerk-authentication-provider/.test(content)) {
      violations.push(file);
    }
  }

  assert.deepEqual(violations, []);
});

test('worker execution service depends on injected registry behavior, not concrete workers', async () => {
  const content = await read(path.join(ROOT, 'src', 'services', 'task-execution-service.js'));

  assert.match(content, /this\.registry/);
  assert.doesNotMatch(content, /planning-worker|discovery-worker|reporting-worker|new BaseWorker|new WorkerRegistry/);
});
