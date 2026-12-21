'use strict';
/* Sliding-window per-key rate limiter with expiry cleanup.
   Used for room creation and invite-code join/reconnect attempts.
   Records are pruned on every hit and by periodic cleanup() calls
   from the server sweep timer, so the map cannot grow unbounded. */
class RateLimiter {
  constructor(opts) {
    opts = opts || {};
    this.limit = opts.limit || 20;          // max hits allowed in window
    this.windowMs = opts.windowMs || 60000;
    this.hits = new Map();                  // key -> [timestamps]
  }
  /* Record a hit; returns true when the key is over the limit. */
  hit(key, now) {
    const t = now == null ? Date.now() : now;
    const arr = (this.hits.get(key) || []).filter((x) => t - x < this.windowMs);
    arr.push(t);
    this.hits.set(key, arr);
    return arr.length > this.limit;
  }
  /* Drop expired timestamps and empty keys. Returns keys removed. */
  cleanup(now) {
    const t = now == null ? Date.now() : now;
    let removed = 0;
    for (const [key, arr] of this.hits) {
      const kept = arr.filter((x) => t - x < this.windowMs);
      if (kept.length === 0) { this.hits.delete(key); removed++; }
      else if (kept.length !== arr.length) this.hits.set(key, kept);
    }
    return removed;
  }
  get size() { return this.hits.size; }
}
module.exports = { RateLimiter };
