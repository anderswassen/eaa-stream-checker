export type FrameworkId = "en301549-v3" | "en301549-v4" | "ada-wcag21aa";

/** Public description of a framework. Mirrors FrameworkInfo in frontend/src/types/report.ts. */
export interface FrameworkInfo {
  id: FrameworkId;
  label: string;
  region: "EU" | "US";
  standard: string;
  wcag: string;
  description: string;
}

/** One WCAG success criterion as the framework presents it. */
export interface WebCriterion {
  /** WCAG number, e.g. "1.4.3" */
  wcag: string;
  /** Identifier in the framework: "9.1.4.3" for EN 301 549, "1.4.3" for the ADA profile */
  clauseId: string;
  title: string;
  helpText?: string;
  wcag22Only?: boolean;
}

/** How a framework presents one of the tool's video checks. */
export interface VideoClauseDef {
  clauseId: string;
  title: string;
  kind: "standard" | "tool";
  /** For tool checks: WCAG criteria the check relates to */
  relatedCriteria?: string[];
  /**
   * Set when the clause IS a WCAG criterion in this framework (ADA profile).
   * The web result for that criterion is folded into this clause.
   */
  wcag?: string;
}

export interface ExtraVideoClause {
  clauseId: string;
  title: string;
  /** Sort position: placed right after this video check key */
  after: string;
  helpText: string;
  note: string;
}

export interface FrameworkProfile {
  info: FrameworkInfo;
  /** axe-core tags that select the rules to run */
  axeTags: string[];
  /** The web check set, in WCAG order */
  webCriteria: WebCriterion[];
  /** Presentation of each video check, keyed by the tool's canonical check key */
  videoClauses: Record<string, VideoClauseDef>;
  /** Standard clauses the tool cannot test at all; always reported as not_tested */
  untestedVideoClauses: ExtraVideoClause[];
}
