import type { FastifyInstance } from "fastify";
import type { AuditStore } from "../types/audit.js";
import { isPersistedStore } from "../store/index.js";

export interface UsageStats {
  /** Completed scans ever stored */
  scans: number;
  /** Individual checks run in those scans; null when it cannot be counted */
  checks: number | null;
  /** Different sites scanned */
  sites: number;
  /** Date of the first stored scan */
  since: string | null;
}

const CACHE_MS = 30_000;

/**
 * GET /stats: public usage totals for the counter on the start page.
 * Real numbers only, and totals only: no address or domain leaves the server.
 */
export async function statsRoutes(app: FastifyInstance, store: AuditStore) {
  let cached: { at: number; value: UsageStats } | null = null;

  async function compute(): Promise<UsageStats> {
    if (isPersistedStore(store)) return store.pg.getTotals();

    // Without a database: what this process still remembers.
    const hosts = new Set<string>();
    let scans = 0;
    let since: string | null = null;
    for (const audit of store.values()) {
      if (audit.status !== "completed") continue;
      scans += 1;
      try {
        hosts.add(new URL(audit.url).hostname);
      } catch {
        // ignore an address that does not parse
      }
      if (!since || audit.timestamp < since) since = audit.timestamp;
    }
    return { scans, checks: null, sites: hosts.size, since };
  }

  app.get("/stats", async (_request, reply) => {
    if (!cached || Date.now() - cached.at > CACHE_MS) {
      cached = { at: Date.now(), value: await compute() };
    }
    reply.header("Cache-Control", "public, max-age=30");
    return cached.value;
  });
}
