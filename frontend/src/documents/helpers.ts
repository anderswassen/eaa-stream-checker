import type { Clause, ClauseGroup, ClauseStatus, Finding, FrameworkInfo, ScanReport } from '../types/report';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "20 November 2026". Returns the fallback when the value is not a date. */
export function formatDate(value: string | undefined | null, fallback = '[DATE]'): string {
  if (!value) return fallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function hostnameOf(url: string | undefined | null): string {
  if (!url) return '[SITE]';
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}

const FALLBACK_FRAMEWORK: FrameworkInfo = {
  id: 'en301549-v3',
  label: 'EU · EN 301 549 V3.2.1',
  region: 'EU',
  standard: 'EN 301 549 V3.2.1 (2021-03)',
  wcag: 'WCAG 2.1 AA',
  description: '',
};

/** Reports stored before frameworks existed may lack the field. */
export function frameworkOf(report: ScanReport): FrameworkInfo {
  return report.framework ?? FALLBACK_FRAMEWORK;
}

export function isAda(framework: FrameworkInfo): boolean {
  return framework.id === 'ada-wcag21aa';
}

/** "WCAG 2.1 AA" becomes "WCAG 2.1" */
export function wcagVersion(framework: FrameworkInfo): string {
  const m = /WCAG\s+\d+(\.\d+)?/.exec(framework.wcag ?? '');
  return m ? m[0] : 'WCAG';
}

export function clausesOf(report: ScanReport): Clause[] {
  return Array.isArray(report.clauses) ? report.clauses : [];
}

export function findingsOf(clause: Clause): Finding[] {
  return Array.isArray(clause.findings) ? clause.findings : [];
}

export const GROUP_ORDER: ClauseGroup[] = ['video', 'perceivable', 'operable', 'understandable', 'robust'];

export const GROUP_NAMES: Record<ClauseGroup, string> = {
  video: 'Video and player',
  perceivable: 'Can be perceived',
  operable: 'Can be operated',
  understandable: 'Can be understood',
  robust: 'Works with assistive tools',
};

export interface ClauseGroupBlock {
  key: string;
  name: string;
  clauses: Clause[];
}

/** Clauses in the five known groups, in a fixed order. Unknown groups are kept at the end. */
export function groupClauses(clauses: Clause[]): ClauseGroupBlock[] {
  const blocks: ClauseGroupBlock[] = GROUP_ORDER.map((g) => ({
    key: g,
    name: GROUP_NAMES[g],
    clauses: clauses.filter((c) => c.group === g),
  }));
  const other = clauses.filter((c) => !GROUP_ORDER.includes(c.group));
  if (other.length > 0) blocks.push({ key: 'other', name: 'Other checks', clauses: other });
  return blocks.filter((b) => b.clauses.length > 0);
}

export const STATUS_ORDER: ClauseStatus[] = ['pass', 'fail', 'needs_review', 'not_applicable', 'not_tested'];

export const STATUS_WORDS: Record<ClauseStatus, string> = {
  pass: 'Passed',
  fail: 'Failed',
  needs_review: 'Needs a person',
  not_applicable: 'Does not apply',
  not_tested: 'Not tested',
};

export function statusWords(status: ClauseStatus): string {
  return STATUS_WORDS[status] ?? 'Not tested';
}

export function countByStatus(clauses: Clause[]): Record<ClauseStatus, number> {
  const n: Record<ClauseStatus, number> = { pass: 0, fail: 0, needs_review: 0, not_applicable: 0, not_tested: 0 };
  for (const c of clauses) {
    if (c.status in n) n[c.status] += 1;
    else n.not_tested += 1;
  }
  return n;
}

export function groupSummary(name: string, clauses: Clause[]): string {
  const n = countByStatus(clauses);
  return `${name}: ${n.pass} passed, ${n.fail} failed, ${n.needs_review} ${n.needs_review === 1 ? 'needs' : 'need'} a person, ${n.not_applicable} ${n.not_applicable === 1 ? 'does' : 'do'} not apply, ${n.not_tested} not tested`;
}

/* ---------- WCAG ---------- */

export type WcagLevel = 'A' | 'AA';

const LEVEL_A = [
  '1.1.1', '1.2.1', '1.2.2', '1.2.3', '1.3.1', '1.3.2', '1.3.3', '1.4.1', '1.4.2',
  '2.1.1', '2.1.2', '2.1.4', '2.2.1', '2.2.2', '2.3.1', '2.4.1', '2.4.2', '2.4.3', '2.4.4',
  '2.5.1', '2.5.2', '2.5.3', '2.5.4',
  '3.1.1', '3.2.1', '3.2.2', '3.2.6', '3.3.1', '3.3.2', '3.3.7',
  '4.1.1', '4.1.2',
];

const LEVEL_AA = [
  '1.2.4', '1.2.5', '1.3.4', '1.3.5', '1.4.3', '1.4.4', '1.4.5', '1.4.10', '1.4.11', '1.4.12', '1.4.13',
  '2.4.5', '2.4.6', '2.4.7', '2.4.11', '2.5.7', '2.5.8',
  '3.1.2', '3.2.3', '3.2.4', '3.3.3', '3.3.4', '3.3.8',
  '4.1.3',
];

/**
 * Every level A and AA success criterion of WCAG 2.2, plus 4.1.1 Parsing
 * (level A in WCAG 2.0 and 2.1, removed in 2.2).
 */
export const WCAG_LEVELS: Record<string, WcagLevel> = Object.fromEntries([
  ...LEVEL_A.map((c) => [c, 'A'] as const),
  ...LEVEL_AA.map((c) => [c, 'AA'] as const),
]);

const WCAG_NUMBER = /^[1-4]\.\d{1,2}\.\d{1,2}$/;

/** The WCAG success criterion a standard clause stands for, when that can be known. */
export function wcagOf(clause: Clause): string | undefined {
  if (clause.wcagMapping) return clause.wcagMapping.replace(/^WCAG\s+/i, '').trim();
  if (clause.kind !== 'standard') return undefined;
  const id = (clause.clauseId ?? '').trim();
  if (WCAG_NUMBER.test(id)) return id;
  const m = /^9\.([1-4]\.\d{1,2}\.\d{1,2})$/.exec(id);
  return m ? m[1] : undefined;
}

export function wcagLevelOf(clause: Clause): WcagLevel | undefined {
  const w = wcagOf(clause);
  return w ? WCAG_LEVELS[w] : undefined;
}

/** Sort key so that 1.4.10 comes after 1.4.3 */
export function compareClauseIds(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10));
  const pb = b.split('.').map((x) => parseInt(x, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i], y = pb[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (Number.isNaN(x) || Number.isNaN(y)) return a.localeCompare(b);
    if (x !== y) return x - y;
  }
  return 0;
}

/* ---------- Reference labels ---------- */

export interface RefLabel {
  /** e.g. "7.1.1", "WCAG 1.4.3", "Player check" */
  primary: string;
  /** Tool check id, e.g. "PL-3". Never a number of the standard. */
  toolId?: string;
  /** e.g. "WCAG 1.4.3" */
  secondary?: string;
}

export function refLabel(clause: Clause): RefLabel {
  const id = (clause.clauseId ?? '').trim();
  if (clause.kind === 'tool') {
    const upper = id.toUpperCase();
    const primary = upper.startsWith('PL') ? 'Player check' : upper.startsWith('ST') ? 'Stream check' : 'Tool check';
    const related = (clause.relatedCriteria ?? []).filter(Boolean).map((c) => `WCAG ${c.replace(/^WCAG\s+/i, '')}`);
    return { primary, toolId: id || undefined, secondary: related.length ? related.join(', ') : undefined };
  }
  const wcag = wcagOf(clause);
  if (wcag && wcag === id) return { primary: `WCAG ${wcag}` };
  return { primary: id || '[NO NUMBER]', secondary: wcag ? `WCAG ${wcag}` : undefined };
}

export function refText(clause: Clause, withToolId = false): string {
  const r = refLabel(clause);
  const first = withToolId && r.toolId ? `${r.primary} ${r.toolId}` : r.primary;
  return r.secondary ? `${first}, ${r.secondary}` : first;
}

/* ---------- Severity ---------- */

const SEVERITY_RANK: Record<string, number> = { critical: 0, major: 1, minor: 2 };

export const SEVERITY_WORDS: Record<string, string> = { critical: 'Critical', major: 'Major', minor: 'Minor' };

export function worstSeverity(clause: Clause): Finding['severity'] | undefined {
  let best: Finding['severity'] | undefined;
  for (const f of findingsOf(clause)) {
    if (!(f.severity in SEVERITY_RANK)) continue;
    if (best === undefined || SEVERITY_RANK[f.severity] < SEVERITY_RANK[best]) best = f.severity;
  }
  return best;
}

/** Failed clauses, worst first. Video comes first among equals. */
export function failedBySeverity(clauses: Clause[]): Clause[] {
  return clauses
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.status === 'fail')
    .sort((a, b) => {
      const sa = SEVERITY_RANK[worstSeverity(a.c) ?? ''] ?? 3;
      const sb = SEVERITY_RANK[worstSeverity(b.c) ?? ''] ?? 3;
      if (sa !== sb) return sa - sb;
      const va = a.c.group === 'video' ? 0 : 1;
      const vb = b.c.group === 'video' ? 0 : 1;
      if (va !== vb) return va - vb;
      return a.i - b.i;
    })
    .map(({ c }) => c);
}

/* ---------- Text ---------- */

/** Generated text never carries em or en dashes. */
export function plain(text: string | undefined | null): string {
  return (text ?? '').replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim();
}

export function truncate(text: string | undefined | null, max: number): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max).trimEnd()}…`;
}

/** The first sentence, or a cut at a word boundary when the sentence is too long. */
export function firstSentence(text: string | undefined | null, max = 170): string {
  const t = plain(text);
  if (!t) return '';
  const m = /^(.+?[.!?])(\s|$)/.exec(t);
  const s = m ? m[1] : t;
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > 60 ? cut.slice(0, sp) : cut).trimEnd()}…`;
}

export function endSentence(text: string): string {
  const t = text.trim();
  if (!t) return t;
  return /[.!?…:]$/.test(t) ? t : `${t}.`;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function pagesCount(report: ScanReport): number {
  const n = report.pagesScanned?.length ?? 0;
  return n > 0 ? n : 1;
}

/* ---------- Statement ---------- */

export type ComplianceLevel = 'partially' | 'not';

/**
 * Conservative choice between the levels of the EU model statement.
 * "Fully compliant" is never generated: a scan cannot show it.
 */
export function complianceLevel(clauses: Clause[]): ComplianceLevel {
  const failed = clauses.filter((c) => c.status === 'fail');
  if (failed.length === 0) return 'partially';
  const tested = clauses.filter((c) => c.status === 'pass' || c.status === 'fail').length;
  const criticalVideo = failed.some(
    (c) => (c.group === 'video' || c.category === 'video') && findingsOf(c).some((f) => f.severity === 'critical'),
  );
  if (criticalVideo) return 'not';
  return failed.length < tested / 4 ? 'partially' : 'not';
}
