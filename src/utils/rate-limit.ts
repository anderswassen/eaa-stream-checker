/**
 * Dependency-free protections for the scan endpoints:
 *  - a per-client fixed-window rate limiter, and
 *  - a global concurrency cap on in-flight scans.
 *
 * Each scan launches a headless browser context, so without these an
 * unauthenticated caller could exhaust CPU/RAM or use the service as an
 * open scanning proxy.
 */

const RATE_LIMIT_MAX = parseInt(process.env.SCAN_RATE_LIMIT_MAX ?? "10", 10);
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.SCAN_RATE_LIMIT_WINDOW_MS ?? "60000", 10);
const MAX_CONCURRENT_SCANS = parseInt(process.env.MAX_CONCURRENT_SCANS ?? "3", 10);

interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();

export interface RateResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

/** Record a hit for a client key and report whether it is within the window limit. */
export function checkRateLimit(key: string, now: number = Date.now()): RateResult {
  let win = windows.get(key);
  if (!win || now >= win.resetAt) {
    win = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    windows.set(key, win);
  }

  win.count += 1;
  const remaining = Math.max(0, RATE_LIMIT_MAX - win.count);
  const retryAfterSeconds = Math.ceil((win.resetAt - now) / 1000);

  return {
    allowed: win.count <= RATE_LIMIT_MAX,
    limit: RATE_LIMIT_MAX,
    remaining,
    retryAfterSeconds,
  };
}

/** Periodically drop expired windows so the map does not grow unbounded. */
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [key, win] of windows) {
    if (now >= win.resetAt) windows.delete(key);
  }
}, RATE_LIMIT_WINDOW_MS);
sweep.unref?.();

// --- Global scan concurrency ---

let activeScans = 0;

/** Try to reserve a scan slot. Returns false if the server is at capacity. */
export function acquireScanSlot(): boolean {
  if (activeScans >= MAX_CONCURRENT_SCANS) return false;
  activeScans += 1;
  return true;
}

/** Release a previously acquired scan slot. */
export function releaseScanSlot(): void {
  if (activeScans > 0) activeScans -= 1;
}

export const scanLimits = {
  rateLimitMax: RATE_LIMIT_MAX,
  rateLimitWindowMs: RATE_LIMIT_WINDOW_MS,
  maxConcurrentScans: MAX_CONCURRENT_SCANS,
};
