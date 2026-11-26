import type {
  Clause,
  ClauseGroup,
  ClauseStatus,
  Finding,
  FrameworkInfo,
} from '../types/report';

export const STATUS_ORDER: ClauseStatus[] = [
  'pass',
  'fail',
  'needs_review',
  'not_applicable',
  'not_tested',
];

export const STATUS_LABEL: Record<ClauseStatus, string> = {
  pass: 'Passed',
  fail: 'Failed',
  needs_review: 'Needs a person',
  not_applicable: 'Does not apply',
  not_tested: 'Not tested',
};

export const GROUP_ORDER: ClauseGroup[] = [
  'video',
  'perceivable',
  'operable',
  'understandable',
  'robust',
];

export const GROUP_LABEL: Record<ClauseGroup, string> = {
  video: 'Video and player',
  perceivable: 'Can be perceived',
  operable: 'Can be operated',
  understandable: 'Can be understood',
  robust: 'Works with assistive tools',
};

/** Short name of the selected standard, for reference labels. */
export function standardName(framework: FrameworkInfo): string {
  if (framework.id === 'ada-wcag21aa') return 'WCAG 2.1';
  // "EN 301 549 V3.2.1 (2021-03)" becomes "EN 301 549 V3.2.1"
  return framework.standard.replace(/\s*\(.*\)\s*$/, '');
}

export function toolCheckName(clause: Clause): string {
  return clause.clauseId.toUpperCase().startsWith('PL') ? 'Player check' : 'Stream check';
}

/**
 * How a check is cited. A clause of the standard gets the standard's name and its
 * number. One of the tool's own checks is named as such and never carries a
 * number of the standard, only the WCAG criteria it relates to.
 */
export function referenceLabel(clause: Clause, framework: FrameworkInfo): string {
  if (clause.kind === 'tool') {
    const related = clause.relatedCriteria ?? [];
    const base = `${toolCheckName(clause)} ${clause.clauseId}`;
    return related.length > 0 ? `${base} · relates to WCAG ${related.join(', ')}` : base;
  }
  const base = `${standardName(framework)} · ${clause.clauseId}`;
  if (framework.id !== 'ada-wcag21aa' && clause.wcagMapping) {
    return `${base} (WCAG ${clause.wcagMapping})`;
  }
  return base;
}

const SEVERITY_RANK: Record<Finding['severity'], number> = { critical: 0, major: 1, minor: 2 };

export function worstSeverity(clause: Clause): Finding['severity'] | null {
  let worst: Finding['severity'] | null = null;
  for (const f of clause.findings) {
    if (worst === null || SEVERITY_RANK[f.severity] < SEVERITY_RANK[worst]) worst = f.severity;
  }
  return worst;
}

export function bySeverity(a: Clause, b: Clause): number {
  const sa = worstSeverity(a);
  const sb = worstSeverity(b);
  const ra = sa ? SEVERITY_RANK[sa] : 3;
  const rb = sb ? SEVERITY_RANK[sb] : 3;
  if (ra !== rb) return ra - rb;
  // Video and player first, as that is what a streaming service is judged on
  if (a.category !== b.category) return a.category === 'video' ? -1 : 1;
  return 0;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${formatDate(iso)}, ${time}`;
}

/** 2026-11-20, for file names */
export function isoDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return 'Not recorded';
  return `${(ms / 1000).toFixed(1)} s`;
}

const WORDS = [
  'No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
];

/** "Five" for 5, "14" for 14 */
export function numberWord(n: number): string {
  return n >= 0 && n < WORDS.length ? WORDS[n] : String(n);
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

export function checkAnchor(clauseId: string): string {
  return `check-${clauseId}`;
}

export function rate(score: number | null): string {
  return score === null ? 'Not known' : `${score} %`;
}

/** Change in pass rate, in words and with a sign. Never colour alone. */
export function changeText(current: number | null, previous: number | null): string {
  if (current === null || previous === null) return 'No earlier scan';
  const diff = current - previous;
  if (diff === 0) return 'No change';
  return diff > 0 ? `Up ${diff}` : `Down ${Math.abs(diff)}`;
}
