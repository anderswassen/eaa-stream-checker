import type { AuditStore } from "./types/audit.js";
import { PersistentStore, createMemoryStore, isPersistedStore } from "./store/index.js";
import { APP_NAME, APP_VERSION, buildApp } from "./app.js";
import { registerFrontend } from "./frontend-static.js";
import { closeBrowser, ensureChromiumAtStartup } from "./services/crawler.js";

const HOST = process.env.HOST ?? "0.0.0.0";
const PORT = parseInt(process.env.PORT ?? "8080", 10);
const GIT_SHA = process.env.GIT_SHA ?? "dev";
const DATABASE_URL = process.env.DATABASE_URL;

// Store: PostgreSQL if DATABASE_URL is set, otherwise in-memory. Both keep a
// bounded number of audits in memory.
let store: AuditStore;
const startupLog: Array<[level: "info" | "error", message: string, err?: unknown]> = [];

if (DATABASE_URL) {
  const pgStore = new PersistentStore(DATABASE_URL);
  try {
    await pgStore.init();
    store = pgStore;
    startupLog.push(["info", "Connected to PostgreSQL: scan history enabled"]);
  } catch (err) {
    startupLog.push(["error", "Failed to connect to PostgreSQL, falling back to in-memory store", err]);
    store = createMemoryStore();
  }
} else {
  store = createMemoryStore();
  startupLog.push(["info", "No DATABASE_URL set: using in-memory store (no scan history)"]);
}

const app = await buildApp({
  store,
  gitSha: GIT_SHA,
  databaseConfigured: !!DATABASE_URL,
  registerFrontend,
  logger: {
    level: "info",
    ...(process.env.NODE_ENV !== "production" && {
      transport: { target: "pino-pretty" },
    }),
  },
});

for (const [level, message, err] of startupLog) {
  if (level === "error") app.log.error({ err }, message);
  else app.log.info(message);
}
if (!process.env.ADMIN_TOKEN) {
  app.log.info("ADMIN_TOKEN is not set: history and the other owner-only endpoints are switched off");
}

// Graceful shutdown
let shuttingDown = false;
const shutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info(`Received ${signal}, shutting down...`);
  try {
    await app.close();
    await closeBrowser();
    if (isPersistedStore(store)) {
      await store.close();
    }
  } catch (err) {
    app.log.error({ err }, "error during shutdown");
  }
  process.exit(0);
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

// A scan must never take the server down with it.
process.on("unhandledRejection", (reason) => {
  app.log.error({ err: reason }, "unhandled promise rejection");
});

try {
  await app.listen({ host: HOST, port: PORT });
  ensureChromiumAtStartup();
  app.log.info(`${APP_NAME} v${APP_VERSION} (${GIT_SHA}) running at http://${HOST}:${PORT}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
