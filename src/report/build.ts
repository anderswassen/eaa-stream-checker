import type { AuditResult, AuditViolation } from "../types/audit.js";
import type { StreamingFinding } from "../services/streaming/types.js";
import { VIDEO_CHECK_META } from "../services/streaming/clause7-mapper.js";
import { getAxeCoverage } from "../services/axe-coverage.js";
import { getFramework } from "../frameworks/index.js";
import type { FrameworkInfo, FrameworkProfile } from "../frameworks/types.js";
import { VIDEO_CHECK_KEYS, fromLegacyVideoId } from "../frameworks/video-checks.js";

/**
 * The one place where an audit becomes a list of clauses and a summary.
 *
 * The report route, the comparison, the trend, the score stored in history
 * and the score in the progress events all call into this module, so they can
 * never disagree. The response types mirror frontend/src/types/report.ts.
 */

export type ClauseStatus = "pass" | "fail" | "needs_review" | "not_applicable" | "not_tested";
export type ClauseGroup = "video" | "perceivable" | "operable" | "understandable" | "robust";

export interface Finding {
  description: string;
  evidence?: string;
  screenshot?: string;
  pageUrl?: string;
  severity: "critical" | "major" | "minor";
}

export interface Clause {
  clauseId: string;
  title: string;
  category: "video" | "web_content";
  kind: "standard" | "tool";
  group: ClauseGroup;
  status: ClauseStatus;
  findings: Finding[];
  recommendation?: string;
  helpText?: string;
  wcagMapping?: string;
  relatedCriteria?: string[];
  wcag22Only?: boolean;
}

export interface ReportSummary {
  totalChecks: number;
  passed: number;
  failed: number;
  needsReview: number;
  notApplicable: number;
  notTested: number;
  passRate: number | null;
  verdict: "not_compliant" | "no_failures_found";
}

export interface ScanReport {
  id: string;
  url: string;
  scannedAt: string;
  status: "completed" | "in_progress" | "failed";
  framework: FrameworkInfo;
  deepScan?: boolean;
  pagesScanned?: Array<{ url: string; title: string; violationCount: number }>;
  warnings?: string[];
  durationMs?: number;
  summary: ReportSummary;
  clauses: Clause[];
}

export interface BuiltReport {
  framework: FrameworkProfile;
  clauses: Clause[];
  summary: ReportSummary;
  /** Warnings that follow from how the audit is read (in addition to audit.warnings) */
  warnings: string[];
}

const MAX_EVIDENCE_CHARS = 4000;
const GROUP_BY_PRINCIPLE: Record<string, ClauseGroup> = {
  "1": "perceivable",
  "2": "operable",
  "3": "understandable",
  "4": "robust",
};
/** When two results are folded into one clause, the more serious one wins. */
const STATUS_RANK: Record<ClauseStatus, number> = {
  fail: 4,
  needs_review: 3,
  pass: 2,
  not_tested: 1,
  not_applicable: 0,
};

function severityOf(impact: AuditViolation["impact"]): Finding["severity"] {
  if (impact === "critical" || impact === "serious") return "critical";
  if (impact === "moderate") return "major";
  return "minor";
}

function isClauseStatus(value: unknown): value is ClauseStatus {
  return typeof value === "string" && value in STATUS_RANK;
}

interface WebResult {
  status: ClauseStatus;
  findings: Finding[];
}

/** Status and findings of one WCAG criterion from the axe results of an audit. */
function evaluateCriterion(audit: AuditResult, wcag: string, coverage: Map<string, string[]>): WebResult {
  const violations = (audit.violations ?? []).filter((v) => v.wcagCriteria?.includes(wcag));
  const incompletes = (audit.incompleteResults ?? []).filter((r) => r.wcagCriteria.includes(wcag));
  const skipped = audit.skippedRules ?? [];
  const activeRules = (coverage.get(wcag) ?? []).filter((rule) => !skipped.includes(rule));

  const findings: Finding[] = violations.map((v) => {
    const evidence = v.nodes.map((n) => n.html).join("\n");
    return {
      description: v.description,
      evidence: evidence.length > MAX_EVIDENCE_CHARS ? `${evidence.slice(0, MAX_EVIDENCE_CHARS)}\n[shortened]` : evidence,
      screenshot: v.nodes.find((n) => n.screenshot)?.screenshot,
      pageUrl: v.nodes.find((n) => n.pageUrl)?.pageUrl,
      severity: severityOf(v.impact),
    };
  });
  for (const r of incompletes) {
    findings.push({
      description: `Could not be decided automatically, check by hand: ${r.description} (${r.nodeCount} element${r.nodeCount === 1 ? "" : "s"}).`,
      evidence: `axe-core rule: ${r.id}`,
      severity: "minor",
    });
  }

  let status: ClauseStatus;
  if (violations.length > 0) status = "fail";
  else if (incompletes.length > 0) status = "needs_review";
  else if (activeRules.length === 0) status = "not_tested";
  else status = "pass";
  return { status, findings };
}

/** Video findings of an audit keyed by canonical check key, with pre-0.10 ids translated. */
function videoFindings(audit: AuditResult): Map<string, StreamingFinding> {
  const legacy = audit.framework === undefined;
  const out = new Map<string, StreamingFinding>();
  for (const f of audit.streaming?.findings ?? []) {
    out.set(legacy ? fromLegacyVideoId(f.clauseId) : f.clauseId, f);
  }
  return out;
}

export function summarize(clauses: Array<{ status: ClauseStatus }>): ReportSummary {
  const count = (s: ClauseStatus) => clauses.filter((c) => c.status === s).length;
  const passed = count("pass");
  const failed = count("fail");
  return {
    totalChecks: clauses.length,
    passed,
    failed,
    needsReview: count("needs_review"),
    notApplicable: count("not_applicable"),
    notTested: count("not_tested"),
    // Only checks with a verdict count. Not applicable, not tested and
    // needs-review checks neither help nor hurt the rate.
    passRate: passed + failed > 0 ? Math.round((100 * passed) / (passed + failed)) : null,
    verdict: failed > 0 ? "not_compliant" : "no_failures_found",
  };
}

/**
 * Build the clause list and summary for an audit, in the framework the audit
 * was scanned with (audits from before v0.10.0: EN 301 549 V3.2.1).
 */
export function buildClauses(audit: AuditResult): BuiltReport {
  const framework = getFramework(audit.framework);
  const coverage = getAxeCoverage(framework.axeTags);
  const warnings: string[] = [];

  // --- Video ---
  const found = videoFindings(audit);
  const meta = new Map(VIDEO_CHECK_META.map((m) => [m.clauseId, m]));
  const noVideoNote =
    audit.videoAnalysis === "failed"
      ? "The video player analysis did not finish, so this check was not run."
      : "No video or audio player was found on the scanned page.";
  const noVideoStatus: ClauseStatus = audit.videoAnalysis === "failed" ? "not_tested" : "not_applicable";
  const foldedCriteria = new Set<string>();

  const standardVideo: Clause[] = [];
  const toolVideo: Clause[] = [];
  for (const key of VIDEO_CHECK_KEYS) {
    const def = framework.videoClauses[key];
    if (!def) continue;
    const finding = found.get(key);
    let status: ClauseStatus = finding && isClauseStatus(finding.status) ? finding.status : noVideoStatus;
    const findings: Finding[] = finding
      ? [{ description: finding.description, evidence: finding.evidence, severity: finding.severity }]
      : [{ description: noVideoNote, severity: "minor" }];

    if (def.wcag) {
      // This clause is a WCAG criterion in this framework: fold the page-level result in.
      foldedCriteria.add(def.wcag);
      const web = evaluateCriterion(audit, def.wcag, coverage);
      // A problem found on the page overrides the player result. A page-level
      // "pass" or "not tested" does not: with no player there is nothing to
      // caption, and with a player the player check is the better evidence.
      findings.push(...web.findings);
      const webFoundProblem = web.status === "fail" || web.status === "needs_review";
      if (webFoundProblem && STATUS_RANK[web.status] > STATUS_RANK[status]) status = web.status;
    }

    const clause: Clause = {
      clauseId: def.clauseId,
      title: def.title,
      category: "video",
      kind: def.kind,
      group: "video",
      status,
      findings,
      helpText: finding?.helpText ?? meta.get(key)?.helpText,
      ...(def.wcag && { wcagMapping: def.wcag }),
      ...(def.relatedCriteria && { relatedCriteria: def.relatedCriteria }),
    };
    (def.kind === "standard" ? standardVideo : toolVideo).push(clause);

    for (const extra of framework.untestedVideoClauses.filter((e) => e.after === key)) {
      standardVideo.push({
        clauseId: extra.clauseId,
        title: extra.title,
        category: "video",
        kind: "standard",
        group: "video",
        status: "not_tested",
        findings: [{ description: extra.note, severity: "minor" }],
        helpText: extra.helpText,
      });
    }
  }
  const byId = (a: Clause, b: Clause) => a.clauseId.localeCompare(b.clauseId, "en", { numeric: true });
  standardVideo.sort(byId);
  // Tool checks: player controls (PL) first, then streaming (ST), each by number.
  toolVideo.sort(byId);

  // --- Web ---
  const webClauses: Clause[] = [];
  for (const criterion of framework.webCriteria) {
    if (foldedCriteria.has(criterion.wcag)) continue;
    const { status, findings } = evaluateCriterion(audit, criterion.wcag, coverage);
    webClauses.push({
      clauseId: criterion.clauseId,
      title: criterion.title,
      category: "web_content",
      kind: "standard",
      group: GROUP_BY_PRINCIPLE[criterion.wcag[0]] ?? "robust",
      status,
      findings,
      helpText: criterion.helpText,
      wcagMapping: criterion.wcag,
      ...(criterion.wcag22Only && { wcag22Only: true }),
    });
  }

  // Findings for criteria outside this framework's check set (possible for
  // audits made before v0.10.0, which always ran the WCAG 2.2 rules too).
  const inSet = new Set(framework.webCriteria.map((c) => c.wcag));
  const outside = (audit.violations ?? []).filter(
    (v) => (v.wcagCriteria?.length ?? 0) > 0 && !v.wcagCriteria.some((c) => inSet.has(c))
  ).length;
  if (outside > 0) {
    warnings.push(
      `${outside} finding${outside === 1 ? "" : "s"} from this scan concern${outside === 1 ? "s" : ""} criteria that are not part of ${framework.info.standard} and ${outside === 1 ? "is" : "are"} not shown.`
    );
  }

  const clauses = [...standardVideo, ...toolVideo, ...webClauses];
  return { framework, clauses, summary: summarize(clauses), warnings };
}

/** The full report as served by GET /api/report/:id. */
export function buildScanReport(audit: AuditResult): ScanReport {
  const built = buildClauses(audit);
  const warnings = [...(audit.warnings ?? []), ...built.warnings];
  return {
    id: audit.id,
    url: audit.url,
    scannedAt: audit.timestamp,
    status: "completed",
    framework: built.framework.info,
    ...(audit.deepScan !== undefined && { deepScan: audit.deepScan }),
    ...(audit.pagesScanned && {
      pagesScanned: audit.pagesScanned.map((p) => ({ url: p.url, title: p.title, violationCount: p.violationCount })),
    }),
    ...(warnings.length > 0 && { warnings }),
    ...(typeof audit.duration === "number" && { durationMs: audit.duration }),
    summary: built.summary,
    clauses: built.clauses,
  };
}

/** Summary of an audit, or null while it has not completed. */
export function auditSummary(audit: AuditResult): ReportSummary | null {
  return audit.status === "completed" ? buildClauses(audit).summary : null;
}

/** The score kept in history and sent in progress events: the pass rate. */
export function auditScore(audit: AuditResult): number | null {
  return auditSummary(audit)?.passRate ?? null;
}

/** clauseId -> status, for comparing two scans. */
export function clauseStatusMap(audit: AuditResult): Map<string, ClauseStatus> {
  return new Map(buildClauses(audit).clauses.map((c) => [c.clauseId, c.status]));
}
