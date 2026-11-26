import type { FrameworkId } from "../frameworks/types.js";

/** Body of POST /scan and /scan/sync. Nothing else is accepted. */
export interface AuditRequest {
  url: string;
  deepScan?: boolean;
  maxPages?: number;
  framework?: FrameworkId;
}

/** An axe "incomplete" result: the rule ran but could not decide. */
export interface IncompleteResult {
  id: string;
  description: string;
  wcagCriteria: string[];
  nodeCount: number;
}

export type AuditStatus = "pending" | "running" | "completed" | "failed";

export interface ViolationNode {
  html: string;
  target: string[];
  failureSummary: string;
  screenshot?: string;
  pageUrl?: string;
}

export interface AuditViolation {
  id: string;
  impact: "minor" | "moderate" | "serious" | "critical";
  description: string;
  helpUrl: string;
  wcagCriteria: string[];
  en301549Clauses: string[];
  nodes: ViolationNode[];
}

export interface PageResult {
  url: string;
  title: string;
  violationCount: number;
  duration: number;
}

export interface AuditResult {
  id: string;
  url: string;
  timestamp: string;
  status: AuditStatus;
  violations: AuditViolation[];
  passes: number;
  incomplete: number;
  inapplicable: number;
  duration?: number;
  error?: string;
  streaming?: import("../services/streaming/types.js").StreamingAnalysisResult;
  deepScan?: boolean;
  pagesScanned?: PageResult[];
  warnings?: string[];
  /** Framework the scan was run against. Absent on audits stored before v0.10.0 (treated as en301549-v3). */
  framework?: FrameworkId;
  /** axe results that need a human decision, merged across pages */
  incompleteResults?: IncompleteResult[];
  /** axe rules that were switched off for this scan (e.g. color-contrast on very heavy pages) */
  skippedRules?: string[];
  /** "analyzed": video checks ran; "none": no player on the page; "failed": the analysis broke */
  videoAnalysis?: "analyzed" | "none" | "failed";
}

export interface EN301549Clause {
  id: string;
  title: string;
  wcagMapping?: string;
  helpText?: string;
  wcag22Only?: boolean;
}

/** Minimal store interface satisfied by both Map and PersistentStore. */
export interface AuditStore {
  get(id: string): AuditResult | undefined;
  set(id: string, audit: AuditResult): unknown;
  has?(id: string): boolean;
  values(): IterableIterator<AuditResult>;
  /** Present on stores that can load audits that are no longer in memory */
  getAsync?(id: string): Promise<AuditResult | undefined>;
}
