import type { FastifyInstance } from "fastify";
import type { AuditStore } from "../types/audit.js";
import { isPersistedStore } from "../store/index.js";
import { requireAdmin } from "../utils/admin.js";
import { parseLimit } from "../utils/rate-limit.js";

/**
 * Owner-only routes: scan history across all visitors, the domain overview
 * and diagnostics. Every route here answers 404 {"error":"Not found"} unless
 * the request carries the right `x-admin-token` (and ADMIN_TOKEN is set).
 *
 * Register inside its own plugin scope: the hook below applies to everything
 * in that scope.
 */
export async function adminRoutes(app: FastifyInstance, store: AuditStore) {
  app.addHook("preHandler", requireAdmin);

  // GET /admin/check: lets the UI verify a stored key
  app.get("/admin/check", async (_request, reply) => reply.status(204).send());

  // GET /history?url=<url>&limit=20  or  ?domain=<host>
  app.get<{ Querystring: { url?: string; domain?: string; limit?: string } }>("/history", async (request, reply) => {
    const { url, domain } = request.query;
    const limit = parseLimit(request.query.limit, 20, 100);
    if (limit === null) {
      return reply.status(400).send({ error: "'limit' must be a positive whole number" });
    }
    if (typeof url !== "string" && typeof domain !== "string") {
      return reply.status(400).send({ error: "Either 'url' or 'domain' query parameter is required" });
    }

    if (typeof url === "string" && url) {
      const scans = isPersistedStore(store) ? await store.pg.getHistory(url, limit) : [];
      return { url, scanCount: scans.length, scans };
    }
    const scans = isPersistedStore(store) && domain ? await store.pg.getDomainHistory(domain, limit) : [];
    return { domain, scanCount: scans.length, scans };
  });

  // GET /domains: recently scanned domains
  app.get<{ Querystring: { limit?: string } }>("/domains", async (request, reply) => {
    const limit = parseLimit(request.query.limit, 20, 100);
    if (limit === null) {
      return reply.status(400).send({ error: "'limit' must be a positive whole number" });
    }
    const domains = isPersistedStore(store) ? await store.pg.getRecentDomains(limit) : [];
    return { domains };
  });

  // GET /score?url=<url>: score statistics for one URL across its history
  app.get<{ Querystring: { url?: string } }>("/score", async (request, reply) => {
    const { url } = request.query;
    if (typeof url !== "string" || !url) {
      return reply.status(400).send({ error: "'url' query parameter is required" });
    }
    if (!isPersistedStore(store)) {
      return reply.status(503).send({ error: "Score history needs a database" });
    }
    return store.pg.getScoreSummary(url);
  });

  // GET /db-status: PostgreSQL diagnostics
  app.get("/db-status", async () => {
    if (!isPersistedStore(store)) {
      return { persistence: "memory", connected: false, tableExists: false, scanCount: null, latestScan: null, error: null };
    }
    const checks: Record<string, unknown> = {
      persistence: "postgresql",
      connected: false,
      tableExists: false,
      scanCount: null,
      latestScan: null,
      error: null,
    };

    try {
      const connectResult = await store.pg.query("SELECT NOW() as server_time");
      checks.connected = true;
      checks.serverTime = connectResult.rows[0].server_time;

      const tableCheck = await store.pg.query(
        `SELECT EXISTS (
          SELECT FROM information_schema.tables
          WHERE table_name = 'scan_results'
        ) as exists`
      );
      checks.tableExists = tableCheck.rows[0].exists;

      if (checks.tableExists) {
        const countResult = await store.pg.query("SELECT COUNT(*) as count FROM scan_results");
        checks.scanCount = parseInt(countResult.rows[0].count, 10);

        const latestResult = await store.pg.query(
          `SELECT id, url, status, score, framework, scanned_at
           FROM scan_results
           ORDER BY scanned_at DESC
           LIMIT 1`
        );
        checks.latestScan = latestResult.rows[0] ?? null;
      }
    } catch (err) {
      checks.error = err instanceof Error ? err.message : String(err);
    }

    return checks;
  });
}
