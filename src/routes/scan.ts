import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { BrowserContext } from "playwright-core";
import { v4 as uuidv4 } from "uuid";
import type { AuditRequest, AuditResult, AuditStore, PageResult } from "../types/audit.js";
import { crawlPage, closeContext, extractInternalLinks, ScanError } from "../services/crawler.js";
import { analyzePage, type AnalysisResult } from "../services/analyzer.js";
import { prepareStreamingAnalysis } from "../services/streaming/index.js";
import {
  createScanEmitter,
  getScanEmitter,
  emitScanProgress,
  endScanEmitter,
  type ScanProgressEvent,
} from "../scan-events.js";
import { auditSummary, buildScanReport } from "../report/build.js";
import { DEFAULT_FRAMEWORK, FRAMEWORK_IDS, getFramework, type FrameworkId } from "../frameworks/index.js";
import { assertUrlAllowed, SsrfError } from "../utils/ssrf.js";
import { requireAdmin } from "../utils/admin.js";
import { checkRateLimit, acquireScanSlot, releaseScanSlot } from "../utils/rate-limit.js";

/** Hard upper bounds for one scan, whatever the page does. */
const SCAN_DEADLINE_MS = 4 * 60_000;
const DEEP_SCAN_DEADLINE_MS = 8 * 60_000;
/** Do not start another deep-scan page with less than this left. */
const MIN_TIME_FOR_PAGE_MS = 60_000;
const MAX_PAGES = 5;
const MAX_SCREENSHOTS_PER_AUDIT = 24;

const CONTRAST_SKIPPED_WARNING =
  "Colour contrast could not be checked because the page was too large to analyze within the time limit. Contrast (1.4.3) is reported as not tested. All other checks ran normally.";

/** The only body POST /scan and /scan/sync accept. Unknown properties are rejected with 400. */
const SCAN_BODY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["url"],
  properties: {
    url: { type: "string", minLength: 1, maxLength: 2048 },
    deepScan: { type: "boolean" },
    maxPages: { type: "integer", minimum: 1, maximum: MAX_PAGES },
    framework: { type: "string", enum: FRAMEWORK_IDS },
  },
} as const;

interface ScanOptions {
  deepScan: boolean;
  maxPages: number;
  framework: FrameworkId;
}

/** Apply rate limiting + SSRF validation shared by /scan and /scan/sync. */
async function guardScanRequest(
  request: FastifyRequest<{ Body: AuditRequest }>,
  reply: FastifyReply
): Promise<{ ok: true; url: string } | { ok: false }> {
  const rate = checkRateLimit(request.ip);
  reply.header("X-RateLimit-Limit", rate.limit);
  reply.header("X-RateLimit-Remaining", rate.remaining);
  if (!rate.allowed) {
    reply.header("Retry-After", rate.retryAfterSeconds);
    reply.status(429).send({
      error: "Too many scan requests. Please slow down.",
      retryAfter: rate.retryAfterSeconds,
    });
    return { ok: false };
  }

  try {
    const validated = await assertUrlAllowed(request.body.url.trim());
    return { ok: true, url: validated.href };
  } catch (err) {
    reply.status(400).send({ error: err instanceof SsrfError ? err.message : "Invalid or disallowed URL" });
    return { ok: false };
  }
}

function newAudit(url: string, options: ScanOptions): AuditResult {
  return {
    id: uuidv4(),
    url,
    timestamp: new Date().toISOString(),
    status: "pending",
    violations: [],
    passes: 0,
    incomplete: 0,
    inapplicable: 0,
    deepScan: options.deepScan,
    framework: options.framework,
  };
}

function optionsFrom(body: AuditRequest): ScanOptions {
  return {
    deepScan: body.deepScan ?? false,
    maxPages: body.maxPages ?? MAX_PAGES,
    framework: body.framework ?? DEFAULT_FRAMEWORK,
  };
}

const PUBLIC_STATUS: Record<string, string> = {
  pending: "in_progress",
  running: "in_progress",
  completed: "completed",
  failed: "failed",
};

/**
 * What a poll of GET /scan/:id returns: progress, not results. No screenshots,
 * no element HTML and no streaming data. The report endpoint has the results.
 */
function publicStatus(audit: AuditResult) {
  return {
    id: audit.id,
    url: audit.url,
    status: PUBLIC_STATUS[audit.status] ?? audit.status,
    timestamp: audit.timestamp,
    framework: audit.framework ?? DEFAULT_FRAMEWORK,
    deepScan: audit.deepScan ?? false,
    ...(audit.error && { error: audit.error }),
    ...(typeof audit.duration === "number" && { duration: audit.duration }),
    ...(audit.warnings && audit.warnings.length > 0 && { warnings: audit.warnings }),
  };
}

/** The final progress event of a scan, from the same summary function as the report. */
function finalEvent(audit: AuditResult): ScanProgressEvent | null {
  if (audit.status === "completed") {
    const summary = auditSummary(audit);
    return {
      type: "complete",
      id: audit.id,
      ...(summary && summary.passRate !== null && { score: summary.passRate }),
      passed: summary?.passed ?? 0,
      failed: summary?.failed ?? 0,
    };
  }
  if (audit.status === "failed") {
    return { type: "error", id: audit.id, message: audit.error ?? "Scan failed" };
  }
  return null;
}

async function loadAudit(store: AuditStore, id: string): Promise<AuditResult | undefined> {
  return store.get(id) ?? (store.getAsync ? await store.getAsync(id) : undefined);
}

export async function scanRoutes(app: FastifyInstance, store: AuditStore) {
  // POST /scan: start an async scan
  app.post<{ Body: AuditRequest }>("/scan", { schema: { body: SCAN_BODY_SCHEMA } }, async (request, reply) => {
    const guard = await guardScanRequest(request, reply);
    if (!guard.ok) return reply;

    if (!acquireScanSlot()) {
      return reply.status(429).send({
        error: "The server is busy with other scans. Try again shortly.",
      });
    }

    const options = optionsFrom(request.body);
    const audit = newAudit(guard.url, options);
    store.set(audit.id, audit);
    createScanEmitter(audit.id);

    // Run the scan in the background. It must never reject unhandled, and the
    // concurrency slot is always released.
    runScan(store, audit, options)
      .catch((err) => request.log.error({ err, scanId: audit.id }, "scan crashed"))
      .finally(releaseScanSlot);

    return reply.status(202).send({ id: audit.id, status: "pending", url: audit.url, framework: options.framework });
  });

  // POST /scan/sync: run a scan and answer with the report when it is done
  app.post<{ Body: AuditRequest }>("/scan/sync", { schema: { body: SCAN_BODY_SCHEMA } }, async (request, reply) => {
    const guard = await guardScanRequest(request, reply);
    if (!guard.ok) return reply;

    if (!acquireScanSlot()) {
      return reply.status(429).send({
        error: "The server is busy with other scans. Try again shortly.",
      });
    }

    const options = optionsFrom(request.body);
    const audit = newAudit(guard.url, options);
    store.set(audit.id, audit);

    try {
      await runScan(store, audit, options);
    } finally {
      releaseScanSlot();
    }
    return audit.status === "completed" ? buildScanReport(audit) : publicStatus(audit);
  });

  // GET /scan/:id: scan status (not the results)
  app.get<{ Params: { id: string } }>("/scan/:id", async (request, reply) => {
    const audit = await loadAudit(store, request.params.id);
    if (!audit) {
      return reply.status(404).send({ error: "Scan not found" });
    }
    return publicStatus(audit);
  });

  // GET /scans: scans currently held in memory. Owner only.
  app.get("/scans", { preHandler: requireAdmin }, async () => {
    return Array.from(store.values()).map((a) => ({
      id: a.id,
      url: a.url,
      status: a.status,
      timestamp: a.timestamp,
      framework: a.framework ?? DEFAULT_FRAMEWORK,
      violationCount: a.violations.length,
    }));
  });

  // GET /scan/:id/stream: SSE endpoint for real-time scan progress
  app.get<{ Params: { id: string } }>("/scan/:id/stream", async (request, reply) => {
    const id = request.params.id;
    const audit = await loadAudit(store, id);

    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "Access-Control-Allow-Origin": "*",
    });
    const send = (event: ScanProgressEvent) => {
      try {
        reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
      } catch {
        // client disconnected
      }
    };

    // A client that connects after the scan ended gets the final event at once.
    const done = audit ? finalEvent(audit) : ({ type: "error", message: "Scan not found" } as ScanProgressEvent);
    const emitter = getScanEmitter(id);
    if (done || !emitter) {
      send(done ?? { type: "error", message: "This scan is no longer running" });
      reply.raw.end();
      return;
    }

    let keepalive: NodeJS.Timeout | undefined;
    const cleanup = () => {
      clearInterval(keepalive);
      emitter.off("progress", handler);
    };
    const handler = (event: ScanProgressEvent) => {
      send(event);
      if (event.type === "complete" || event.type === "error") {
        cleanup();
        reply.raw.end();
      }
    };
    emitter.on("progress", handler);

    keepalive = setInterval(() => {
      try {
        reply.raw.write(": keepalive\n\n");
      } catch {
        cleanup();
      }
    }, 15000);

    request.raw.on("close", cleanup);
  });
}

function publicErrorMessage(err: unknown): string {
  if (err instanceof ScanError || err instanceof SsrfError) return err.message;
  const message = err instanceof Error ? err.message : String(err);
  return `The scan could not be completed: ${message.split("\n")[0].slice(0, 300)}`;
}

interface ScanState {
  /** Set when the deadline passed or the scan failed: stop starting new work */
  cancelled: boolean;
  deadlineAt: number;
  /** Every browser context this scan opened, so all of them can be closed at the end */
  contexts: Set<BrowserContext>;
}

/**
 * Run one scan to its end. Never throws: the outcome is written to the audit
 * (completed or failed), stored, and announced on the scan's event stream.
 * An overall deadline bounds the whole scan, whatever the page does.
 */
async function runScan(store: AuditStore, audit: AuditResult, options: ScanOptions): Promise<void> {
  const start = Date.now();
  const deadlineMs = options.deepScan ? DEEP_SCAN_DEADLINE_MS : SCAN_DEADLINE_MS;
  const state: ScanState = { cancelled: false, deadlineAt: start + deadlineMs, contexts: new Set() };
  audit.status = "running";

  let timer: NodeJS.Timeout | undefined;
  try {
    const work = performScan(audit, options, state, start);
    work.catch(() => {}); // if the deadline wins, the late rejection is expected
    await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new ScanError(`The scan did not finish within ${deadlineMs / 60_000} minutes and was stopped.`)
            ),
          deadlineMs
        );
      }),
    ]);
    audit.status = "completed";
  } catch (err) {
    audit.status = "failed";
    audit.error = publicErrorMessage(err);
    if (!(err instanceof ScanError || err instanceof SsrfError)) {
      console.error(`[scan ${audit.id}] failed:`, err);
    }
  } finally {
    clearTimeout(timer);
    state.cancelled = true;
    audit.duration = Date.now() - start;
    // Closing the contexts also ends anything still running in them.
    await Promise.all([...state.contexts].map((context) => closeContext(context)));
    try {
      store.set(audit.id, audit);
    } catch (err) {
      console.error(`[scan ${audit.id}] could not be stored:`, err);
    }
    const event = finalEvent(audit);
    if (event) emitScanProgress(audit.id, event);
    endScanEmitter(audit.id);
  }
}

function addWarning(audit: AuditResult, warning: string): void {
  if (!audit.warnings?.includes(warning)) audit.warnings = [...(audit.warnings ?? []), warning];
}

/** Merge one page's axe results into the audit, skipping elements already reported. */
function mergeAnalysis(audit: AuditResult, analysis: AnalysisResult): void {
  const existingKeys = new Set(
    audit.violations.flatMap((v) => v.nodes.map((n) => `${v.id}::${n.target.join(",")}`))
  );
  for (const violation of analysis.violations) {
    const newNodes = violation.nodes.filter((n) => !existingKeys.has(`${violation.id}::${n.target.join(",")}`));
    if (newNodes.length === 0) continue;
    const existing = audit.violations.find((v) => v.id === violation.id);
    if (existing) existing.nodes.push(...newNodes);
    else audit.violations.push({ ...violation, nodes: newNodes });
  }

  const incompletes = audit.incompleteResults ?? [];
  for (const result of analysis.incompleteResults) {
    const existing = incompletes.find((r) => r.id === result.id);
    if (existing) existing.nodeCount += result.nodeCount;
    else incompletes.push({ ...result });
  }
  audit.incompleteResults = incompletes;

  audit.passes += analysis.passes;
  audit.incomplete += analysis.incomplete;
  audit.inapplicable += analysis.inapplicable;

  if (analysis.colorContrastSkipped) {
    audit.skippedRules = Array.from(new Set([...(audit.skippedRules ?? []), "color-contrast"]));
    addWarning(audit, CONTRAST_SKIPPED_WARNING);
  }
}

async function performScan(audit: AuditResult, options: ScanOptions, state: ScanState, start: number): Promise<void> {
  const id = audit.id;
  const url = audit.url;
  const tags = getFramework(options.framework).axeTags;
  const track = (context: BrowserContext) => {
    state.contexts.add(context);
  };
  const stopIfCancelled = () => {
    if (state.cancelled) throw new ScanError("The scan was stopped.");
  };
  let screenshotBudget = MAX_SCREENSHOTS_PER_AUDIT;

  emitScanProgress(id, { type: "phase", phase: "connecting", message: "Loading page in browser" });
  const crawl = await crawlPage(url, track);
  stopIfCancelled();

  emitScanProgress(id, { type: "phase", phase: "analyzing", message: "Running accessibility checks" });

  // Run axe-core web accessibility audit on the primary page
  const analysis = await analyzePage(crawl.page, { tags, pageUrl: url, screenshotBudget });
  stopIfCancelled();
  screenshotBudget -= analysis.screenshotsTaken;
  mergeAnalysis(audit, analysis);

  emitScanProgress(id, {
    type: "web_complete",
    passed: analysis.passes,
    failed: analysis.violations.length,
    incomplete: analysis.incomplete,
  });

  const pageResults: PageResult[] = [
    {
      url,
      title: crawl.title,
      violationCount: analysis.violations.length,
      duration: Date.now() - start,
    },
  ];

  // Run streaming-specific analysis, only if the page has a video player
  try {
    // Shadow-DOM-aware gate: use the same deep query as the detector so the
    // gate and detector cannot disagree. Avoids the old broad
    // [class*="player"]/[id*="player"] match that caught unrelated <script>s.
    const hasVideo = await crawl.page.evaluate(() => {
      if (window.__eaaDeepAll('video, audio').length > 0) return true;
      if (
        window.__eaaDeepFind(
          '.video-js, .jwplayer, .plyr, [class*="bitmovin"], bitmovin-player, eyevinn-video'
        )
      )
        return true;
      const playerHost =
        /youtube\.com|youtu\.be|vimeo|dailymotion|twitch|brightcove|wistia|vidyard|jwplayer|eyevinn/i;
      return window
        .__eaaDeepAll('iframe')
        .some((f) => playerHost.test((f as HTMLIFrameElement).src || ''));
    });

    if (hasVideo) {
      emitScanProgress(id, { type: "phase", phase: "streaming", message: "Analyzing video player" });
      const streaming = prepareStreamingAnalysis(crawl.page);
      await streaming.setupInterception();
      await crawl.page.reload({ waitUntil: "domcontentloaded" });
      await crawl.page.waitForTimeout(3000);
      audit.streaming = await streaming.analyze();
      audit.videoAnalysis = "analyzed";
      for (const warning of audit.streaming.warnings ?? []) addWarning(audit, warning);

      emitScanProgress(id, {
        type: "streaming_complete",
        playerType: audit.streaming.playerType,
        hasCaptions: audit.streaming.captions?.hasCaptions ?? false,
        hasAudioDescription: audit.streaming.audioDescription?.hasAudioDescription ?? false,
      });
    } else {
      audit.videoAnalysis = "none";
      emitScanProgress(id, {
        type: "streaming_complete",
        playerType: null,
        hasCaptions: false,
        hasAudioDescription: false,
      });
    }
  } catch (streamingErr) {
    stopIfCancelled();
    // Not swallowed: the report says the video checks did not run, and why.
    console.warn(`[scan ${id}] streaming analysis failed:`, streamingErr);
    const reason =
      streamingErr instanceof Error ? streamingErr.message.split("\n")[0].slice(0, 160) : String(streamingErr);
    audit.streaming = undefined;
    audit.videoAnalysis = "failed";
    addWarning(
      audit,
      `The video player analysis could not be completed (${reason}). The video checks are reported as not tested.`
    );
    emitScanProgress(id, {
      type: "streaming_complete",
      playerType: null,
      hasCaptions: false,
      hasAudioDescription: false,
    });
  }
  stopIfCancelled();

  // Deep scan: crawl additional internal pages
  if (options.deepScan) {
    emitScanProgress(id, { type: "phase", phase: "crawling", message: "Scanning additional pages" });
    const maxPages = Math.min(Math.max(options.maxPages, 1), MAX_PAGES);
    let additionalUrls: string[] = [];
    if (maxPages > 1) {
      const internalLinks = await extractInternalLinks(crawl.page, url, maxPages * 2);
      const seedPath = new URL(url).pathname;
      // Filter out the seed URL and take up to maxPages - 1 additional pages
      additionalUrls = internalLinks
        .filter((link) => link !== url && new URL(link).pathname !== seedPath)
        .slice(0, maxPages - 1);
    }
    // The seed page is done with: free its memory before opening more pages.
    await closeContext(crawl.context);

    for (const pageUrl of additionalUrls) {
      stopIfCancelled();
      if (state.deadlineAt - Date.now() < MIN_TIME_FOR_PAGE_MS) {
        addWarning(
          audit,
          `The deep scan stopped after ${pageResults.length} of ${additionalUrls.length + 1} pages because the time limit was close.`
        );
        break;
      }
      const pageStart = Date.now();
      let pageContext: BrowserContext | undefined;
      try {
        const pageCrawl = await crawlPage(pageUrl, track);
        pageContext = pageCrawl.context;
        const pageAnalysis = await analyzePage(pageCrawl.page, {
          tags,
          pageUrl,
          screenshotBudget,
          disableColorContrast: audit.skippedRules?.includes("color-contrast") ?? false,
        });
        stopIfCancelled();
        screenshotBudget -= pageAnalysis.screenshotsTaken;
        mergeAnalysis(audit, pageAnalysis);

        pageResults.push({
          url: pageUrl,
          title: pageCrawl.title,
          violationCount: pageAnalysis.violations.length,
          duration: Date.now() - pageStart,
        });
        emitScanProgress(id, {
          type: "page_scanned",
          pageUrl,
          pageTitle: pageCrawl.title,
          pageViolations: pageAnalysis.violations.length,
          pageCurrent: pageResults.length,
          pageTotal: additionalUrls.length + 1,
        });
      } catch (pageErr) {
        stopIfCancelled();
        const reason = pageErr instanceof Error ? pageErr.message.split("\n")[0].slice(0, 160) : "unknown error";
        console.warn(`[scan ${id}] deep scan page failed (${pageUrl}):`, reason);
        pageResults.push({
          url: pageUrl,
          title: `Could not be scanned: ${reason}`,
          violationCount: 0,
          duration: Date.now() - pageStart,
        });
        addWarning(audit, `One or more pages of the deep scan could not be scanned. They are listed with the reason.`);
      } finally {
        await closeContext(pageContext);
        if (pageContext) state.contexts.delete(pageContext);
      }
    }

    audit.pagesScanned = pageResults;
  }

  emitScanProgress(id, { type: "phase", phase: "mapping", message: "Building report" });
}
