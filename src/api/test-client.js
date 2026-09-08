import http from 'node:http';

export async function startTestServer(app) {
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

export async function apiRequest(baseUrl, path, { method = 'GET', userId = null, headers = {}, body = null } = {}) {
  const requestHeaders = { ...headers };
  if (userId) requestHeaders['x-digimind-user-id'] = userId;
  if (body) requestHeaders['content-type'] = 'application/json';

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: requestHeaders,
    body: body ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null
  };
}
