export async function logRequest(req, res, next) {
  await next();
  const started = new Date(req.context?.startedAt || Date.now()).getTime();
  const durationMs = Math.max(0, Date.now() - started);
  console.log(JSON.stringify({
    requestId: req.context?.requestId,
    method: req.method,
    path: req.url?.split('?')[0],
    status: res.statusCode,
    durationMs
  }));
}
