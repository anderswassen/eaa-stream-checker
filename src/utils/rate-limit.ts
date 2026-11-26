/**
 * Dependency-free protections for the scan endpoints:
 *  - a per-client fixed-window rate limiter, and
 *  - a global concurrency cap on in-flight scans.
 *
 * Each scan launches a headless browser context, so without these an
 * unauthenticated caller could exhaust CPU/RAM or use the service as an
 * open scanning proxy.
 */

function positiveIntEnv(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const RATE_LIMIT_MAX = positiveIntEnv("SCAN_RATE_LIMIT_MAX", 10);
const RATE_LIMIT_WINDOW_MS = positiveIntEnv("SCAN_RATE_LIMIT_WINDOW_MS", 60000);
const MAX_CONCURRENT_SCANS = positiveIntEnv("MAX_CONCURRENT_SCANS", 3);

/**
 * Parse the TRUST_PROXY setting: "true", "false", or the number of proxy hops
 * in front of the server. Default is 1 (one reverse proxy), so that
 * X-Forwarded-For entries added by the client itself are not believed.
 */
export function parseTrustProxy(value: string | undefined): boolean | number {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "") return 1;
  if (v === "true") return true;
  if (v === "false" || v === "0") return false;
  const hops = Number(v);
  return Number.isInteger(hops) && hops > 0 && hops <= 10 ? hops : 1;
}

/**
 * The value to hand to Fastify's `trustProxy`. A hop count N becomes a
 * function that believes the N addresses closest to the server (Fastify 5
 * itself treats a bare number as "trust nobody").
 */
export function trustProxyOption(value: string | undefined): boolean | ((address: string, hop: number) => boolean) {
  const parsed = parseTrustProxy(value);
  if (typeof parsed === "boolean") return parsed;
  return (_address: string, hop: number) => hop < parsed;
}

/**
 * Parse a `limit` query parameter: a positive integer, capped at `max`.
 * Returns `fallback` when absent and `null` when present but invalid.
 */
export function parseLimit(value: unknown, fallback: number, max: number): number | null {
  if (value === undefined || value === null || value === "") return Math.min(fallback, max);
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  if (!/^\d{1,9}$/.test(text)) return null;
  const n = Number(text);
  if (n < 1) return null;
  return Math.min(n, max);
}

/** Forget all rate-limit windows and scan slots (tests only). */
export function resetRateLimits(): void {
  windows.clear();
  activeScans = 0;
}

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
