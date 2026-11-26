import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import cors from "@fastify/cors";
import type { AuditStore } from "./types/audit.js";
import { isPersistedStore } from "./store/index.js";
import { healthRoutes } from "./routes/health.js";
import { scanRoutes } from "./routes/scan.js";
import { reportRoutes } from "./routes/report.js";
import { mappingRoutes } from "./routes/mappings.js";
import { frameworkRoutes } from "./routes/frameworks.js";
import { adminRoutes } from "./routes/admin.js";
import { statsRoutes } from "./routes/stats.js";
import { trustProxyOption } from "./utils/rate-limit.js";
import { FRAMEWORK_IDS, getFramework } from "./frameworks/index.js";
import { getAxeCoverage, installedAxeVersion } from "./services/axe-coverage.js";

export const APP_NAME = "EAA Checker";
export const APP_VERSION = "0.10.0";

export interface BuildAppOptions {
  store: AuditStore;
  logger?: boolean | Record<string, unknown>;
  gitSha?: string;
  databaseConfigured?: boolean;
  /** Renders index.html for a client-side route. Set when the built frontend is served. */
  registerFrontend?: (app: FastifyInstance) => Promise<((path: string) => string) | null>;
}

/**
 * Build the Fastify application. Kept apart from server.ts (which listens on
 * a port and owns process signals) so tests can drive it with `app.inject`.
 */
export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { store } = options;

  const serverOptions: FastifyServerOptions = {
    // How many reverse proxies to believe when reading the client address from
    // X-Forwarded-For. Set with TRUST_PROXY (hops, "true" or "false"; default 1).
    trustProxy: trustProxyOption(process.env.TRUST_PROXY),
    logger: options.logger ?? false,
    bodyLimit: 16 * 1024,
    ajv: {
      // Strict request bodies: unknown properties are an error (Fastify's
      // default silently removes them) and types are not coerced.
      customOptions: { removeAdditional: false, coerceTypes: false, allErrors: false },
    },
  };
  const app: FastifyInstance = Fastify(serverOptions);

  await app.register(cors, { origin: true });

  app.setErrorHandler((error: Error & { validation?: unknown; statusCode?: number }, request, reply) => {
    if (error.validation) {
      return reply.status(400).send({ error: `Invalid request: ${error.message}` });
    }
    const status = typeof error.statusCode === "number" && error.statusCode >= 400 ? error.statusCode : 500;
    if (status >= 500) {
      request.log.error({ err: error }, "request failed");
      return reply.status(status).send({ error: "Internal server error" });
    }
    return reply.status(status).send({ error: error.message });
  });

  // Derive once, at startup, what the installed axe-core can and cannot test.
  for (const id of FRAMEWORK_IDS) {
    const profile = getFramework(id);
    const coverage = getAxeCoverage(profile.axeTags);
    const untested = profile.webCriteria.filter((c) => !coverage.has(c.wcag)).map((c) => c.wcag);
    app.log.info(
      `axe-core ${installedAxeVersion()} / ${id}: ${profile.webCriteria.length - untested.length} of ${profile.webCriteria.length} criteria have automated rules; not tested: ${untested.join(", ")}`
    );
  }

  app.get("/version", async () => ({
    name: APP_NAME,
    version: APP_VERSION,
    sha: options.gitSha ?? "dev",
    persistence: isPersistedStore(store) ? "postgresql" : "memory",
    databaseConfigured: options.databaseConfigured ?? false,
  }));

  await app.register(healthRoutes);
  await app.register(
    async (instance) => {
      await scanRoutes(instance, store);
      await reportRoutes(instance, store);
      await instance.register(mappingRoutes);
      await instance.register(frameworkRoutes);
      await instance.register(async (stats) => statsRoutes(stats, store));
      await instance.register(async (admin) => adminRoutes(admin, store));
    },
    { prefix: "/api" }
  );

  const renderFrontend = options.registerFrontend ? await options.registerFrontend(app) : null;

  // Unknown API paths get a JSON 404 (the same answer the owner-only routes
  // give without a valid token). Other GETs fall back to the single-page app.
  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split("?")[0];
    const isPage = request.method === "GET" && !path.startsWith("/api/") && path !== "/api";
    if (renderFrontend && isPage) {
      return reply.type("text/html").send(renderFrontend(path));
    }
    return reply.status(404).send({ error: "Not found" });
  });

  return app;
}
