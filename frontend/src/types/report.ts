export type FrameworkId = 'en301549-v3' | 'en301549-v4' | 'ada-wcag21aa';

export interface FrameworkInfo {
  id: FrameworkId;
  /** Short label for selectors, e.g. "EU · EN 301 549 V3.2.1" */
  label: string;
  region: 'EU' | 'US';
  /** Full citation, e.g. "EN 301 549 V3.2.1 (2021-03)" */
  standard: string;
  /** e.g. "WCAG 2.1 AA" */
  wcag: string;
  /** One plain sentence about when to choose it */
  description: string;
}

export type ClauseStatus = 'pass' | 'fail' | 'needs_review' | 'not_applicable' | 'not_tested';

export type ClauseGroup = 'video' | 'perceivable' | 'operable' | 'understandable' | 'robust';

export interface Finding {
  description: string;
  evidence?: string;
  screenshot?: string;
  pageUrl?: string;
  severity: 'critical' | 'major' | 'minor';
}

export interface Clause {
  /** Standard clause number ("7.1.1", "9.1.4.3", or "1.4.3" in the ADA profile) or a tool check id ("PL-3") */
  clauseId: string;
  title: string;
  category: 'video' | 'web_content';
  /** "standard" = a real clause of the selected standard; "tool" = one of the tool's own checks */
  kind: 'standard' | 'tool';
  group: ClauseGroup;
  status: ClauseStatus;
  findings: Finding[];
  recommendation?: string;
  helpText?: string;
  /** WCAG success criterion this clause corresponds to, e.g. "1.4.3" */
  wcagMapping?: string;
  /** For tool checks: WCAG criteria they relate to */
  relatedCriteria?: string[];
  wcag22Only?: boolean;
}

export interface PageScanned {
  url: string;
  title: string;
  violationCount: number;
}

export interface ReportSummary {
  totalChecks: number;
  passed: number;
  failed: number;
  needsReview: number;
  notApplicable: number;
  notTested: number;
  /** round(100 * passed / (passed + failed)); null when nothing was tested */
  passRate: number | null;
  /** An automated scan never claims compliance */
  verdict: 'not_compliant' | 'no_failures_found';
}

export interface ScanReport {
  id: string;
  url: string;
  scannedAt: string;
  status: 'completed' | 'in_progress' | 'failed';
  framework: FrameworkInfo;
  deepScan?: boolean;
  pagesScanned?: PageScanned[];
  warnings?: string[];
  /** Scan duration in milliseconds, when known */
  durationMs?: number;
  summary: ReportSummary;
  clauses: Clause[];
}

export interface ReportTrend {
  latestScore: number | null;
  previousScore: number | null;
  trend: 'improving' | 'declining' | 'stable' | 'insufficient_data';
  scanCount: number;
  previousScanDate: string | null;
}
