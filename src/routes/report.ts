import type { FastifyInstance } from "fastify";
import type { AuditResult, AuditStore } from "../types/audit.js";
import { isPersistedStore } from "../store/index.js";
import { DEFAULT_FRAMEWORK } from "../frameworks/index.js";
import { auditScore, buildScanReport, clauseStatusMap, type ClauseStatus } from "../report/build.js";

async function loadAudit(store: AuditStore, id: string): Promise<AuditResult | undefined> {
  return store.get(id) ?? (store.getAsync ? await store.getAsync(id) : undefined);
}

interface Previous {
  /** The completed scan of the same URL and framework immediately before the viewed one */
  audit: AuditResult | null;
  /** Completed scans of that URL and framework up to and including the viewed one */
  scanCount: number;
}

/**
 * Find the scan to compare a report with: same URL, same framework, completed,
 * and the latest one BEFORE the viewed scan (not simply the newest scan).
 */
async function findPrevious(store: AuditStore, audit: AuditResult): Promise<Previous> {
  const framework = audit.framework ?? DEFAULT_FRAMEWORK;

  if (isPersistedStore(store)) {
    const { previous, countUpTo } = await store.pg.getPrevious(audit.url, framework, audit.timestamp);
    const prevAudit = previous ? await store.pg.get(previous.id) : undefined;
    return { audit: prevAudit && prevAudit.status === "completed" ? prevAudit : null, scanCount: countUpTo };
  }

  const viewedAt = Date.parse(audit.timestamp);
  const earlier = Array.from(store.values())
    .filter(
      (a) =>
        a.id !== audit.id &&
        a.url === audit.url &&
        a.status === "completed" &&
        (a.framework ?? DEFAULT_FRAMEWORK) === framework &&
        Date.parse(a.timestamp) < viewedAt
    )
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  return { audit: earlier[0] ?? null, scanCount: earlier.length + 1 };
}

const PROBLEM: ClauseStatus[] = ["fail", "needs_review"];

export async function reportRoutes(app: FastifyInstance, store: AuditStore) {
  /** Loads a completed audit or answers 404/409. */
  async function completedAudit(id: string, reply: { status: (code: number) => { send: (body: unknown) => unknown } }) {
    const audit = await loadAudit(store, id);
    if (!audit) {
      reply.status(404).send({ error: "Scan not found" });
      return null;
    }
    if (audit.status !== "completed") {
      reply.status(409).send(
        audit.status === "failed"
          ? { error: audit.error ?? "Scan failed", status: "failed" }
          : { error: "Scan not yet completed", status: "in_progress" }
      );
      return null;
    }
    return audit;
  }

  // GET /report/:id: the report, as ScanReport in frontend/src/types/report.ts
  app.get<{ Params: { id: string } }>("/report/:id", async (request, reply) => {
    const audit = await completedAudit(request.params.id, reply);
    if (!audit) return reply;
    return buildScanReport(audit);
  });

  // GET /report/:id/trend: this scan's pass rate against the scan before it
  app.get<{ Params: { id: string } }>("/report/:id/trend", async (request, reply) => {
    const audit = await completedAudit(request.params.id, reply);
    if (!audit) return reply;

    const previous = await findPrevious(store, audit);
    const latestScore = auditScore(audit);
    // Recomputed from the stored audit with today's rules, so both numbers
    // are measured the same way even if the older scan predates this version.
    const previousScore = previous.audit ? auditScore(previous.audit) : null;

    let trend: "improving" | "declining" | "stable" | "insufficient_data";
    if (!previous.audit || latestScore === null || previousScore === null) trend = "insufficient_data";
    else if (latestScore > previousScore) trend = "improving";
    else if (latestScore < previousScore) trend = "declining";
    else trend = "stable";

    return {
      latestScore,
      previousScore,
      trend,
      scanCount: previous.scanCount,
      previousScanDate: previous.audit?.timestamp ?? null,
    };
  });

  // GET /report/:id/comparison: what changed since the scan before this one
  app.get<{ Params: { id: string } }>("/report/:id/comparison", async (request, reply) => {
    const audit = await completedAudit(request.params.id, reply);
    if (!audit) return reply;

    const previous = await findPrevious(store, audit);
    if (!previous.audit) {
      return { hasPrevious: false, changes: [] };
    }

    const currentMap = clauseStatusMap(audit);
    const previousMap = clauseStatusMap(previous.audit);

    type ChangeType = "regression" | "fixed" | "new_issue";
    const changes: Array<{
      clauseId: string;
      previousStatus: ClauseStatus | null;
      currentStatus: ClauseStatus;
      change: ChangeType;
    }> = [];

    for (const [clauseId, currentStatus] of currentMap) {
      const previousStatus = previousMap.get(clauseId) ?? null;
      let change: ChangeType | null = null;

      if (previousStatus === "pass" && PROBLEM.includes(currentStatus)) {
        change = "regression";
      } else if (previousStatus !== null && PROBLEM.includes(previousStatus) && currentStatus === "pass") {
        change = "fixed";
      } else if (
        currentStatus === "fail" &&
        (previousStatus === null || previousStatus === "not_tested" || previousStatus === "not_applicable")
      ) {
        change = "new_issue";
      }

      if (change) changes.push({ clauseId, previousStatus, currentStatus, change });
    }

    // The id of the earlier scan is deliberately not returned: scan ids are
    // the only thing protecting a report, and history is owner-only.
    return {
      hasPrevious: true,
      previousScanDate: previous.audit.timestamp,
      changes,
    };
  });
}
