export class CrawlFrontier {
  constructor({ maxUrls = 50, maxDepth = 1, scopeCheck = () => true } = {}) {
    this.maxUrls = maxUrls;
    this.maxDepth = maxDepth;
    this.scopeCheck = scopeCheck;
    this.queue = [];
    this.queued = new Set();
    this.visited = new Set();
    this.rejected = [];
  }

  enqueue(url, { depth = 0, source = 'configured_seed', priority = 0 } = {}) {
    if (!url || this.queued.has(url) || this.visited.has(url)) return false;
    if (depth > this.maxDepth) { this.rejected.push({ url, depth, reason: 'max_depth' }); return false; }
    if (this.queued.size >= this.maxUrls) { this.rejected.push({ url, depth, reason: 'max_urls' }); return false; }
    if (!this.scopeCheck(url)) { this.rejected.push({ url, depth, reason: 'out_of_scope' }); return false; }
    this.queue.push({ url, depth, source, priority });
    this.queued.add(url);
    this.queue.sort((a, b) => a.depth - b.depth || a.priority - b.priority || a.url.localeCompare(b.url));
    return true;
  }

  next() {
    const item = this.queue.shift() || null;
    if (item) this.visited.add(item.url);
    return item;
  }

  get size() { return this.queue.length; }
}
