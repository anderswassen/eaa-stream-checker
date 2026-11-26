import type { Clause, ClauseStatus, Finding } from '../types/report';
import { STATUS_LABEL, STATUS_ORDER } from '../lib/report';

interface FilterBarProps {
  clauses: Clause[];
  shown: number;
  statusFilter: Set<ClauseStatus>;
  severityFilter: Set<Finding['severity']>;
  categoryFilter: Set<Clause['category']>;
  onStatusChange: (s: Set<ClauseStatus>) => void;
  onSeverityChange: (s: Set<Finding['severity']>) => void;
  onCategoryChange: (s: Set<Clause['category']>) => void;
}

function Chip({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="chip" aria-pressed={active}>
      {label}
      <span className="n">{count}</span>
    </button>
  );
}

function toggleSet<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

const SEVERITIES: { id: Finding['severity']; label: string }[] = [
  { id: 'critical', label: 'Critical' },
  { id: 'major', label: 'Major' },
  { id: 'minor', label: 'Minor' },
];

export function FilterBar({
  clauses,
  shown,
  statusFilter,
  severityFilter,
  categoryFilter,
  onStatusChange,
  onSeverityChange,
  onCategoryChange,
}: FilterBarProps) {
  const statusCount = (s: ClauseStatus) => clauses.filter((c) => c.status === s).length;

  // Severity counts checks that have an open finding of that severity
  const severityCount = (s: Finding['severity']) =>
    clauses.filter(
      (c) => (c.status === 'fail' || c.status === 'needs_review') && c.findings.some((f) => f.severity === s),
    ).length;

  const video = clauses.filter((c) => c.category === 'video').length;
  const web = clauses.length - video;
  const active = statusFilter.size > 0 || severityFilter.size > 0 || categoryFilter.size > 0;

  return (
    <div className="filters no-print">
      <div className="filter-row" role="group" aria-label="Filter by result">
        <span className="filter-name" aria-hidden="true">
          Result
        </span>
        {STATUS_ORDER.filter((s) => statusCount(s) > 0).map((s) => (
          <Chip
            key={s}
            label={STATUS_LABEL[s]}
            count={statusCount(s)}
            active={statusFilter.has(s)}
            onClick={() => onStatusChange(toggleSet(statusFilter, s))}
          />
        ))}
      </div>
      <div className="filter-row" role="group" aria-label="Filter by severity of open findings">
        <span className="filter-name" aria-hidden="true">
          Severity
        </span>
        {SEVERITIES.map((s) => (
          <Chip
            key={s.id}
            label={s.label}
            count={severityCount(s.id)}
            active={severityFilter.has(s.id)}
            onClick={() => onSeverityChange(toggleSet(severityFilter, s.id))}
          />
        ))}
      </div>
      <div className="filter-row" role="group" aria-label="Filter by area">
        <span className="filter-name" aria-hidden="true">
          Area
        </span>
        <Chip
          label="Video and player"
          count={video}
          active={categoryFilter.has('video')}
          onClick={() => onCategoryChange(toggleSet(categoryFilter, 'video'))}
        />
        <Chip
          label="The web page"
          count={web}
          active={categoryFilter.has('web_content')}
          onClick={() => onCategoryChange(toggleSet(categoryFilter, 'web_content'))}
        />
      </div>
      <div className="filter-row">
        <p className="small" role="status">
          Showing {shown} of {clauses.length} checks.
        </p>
        {active && (
          <button
            type="button"
            className="link-btn"
            style={{ padding: '6px 0' }}
            onClick={() => {
              onStatusChange(new Set());
              onSeverityChange(new Set());
              onCategoryChange(new Set());
            }}
          >
            Clear the filters
          </button>
        )}
      </div>
    </div>
  );
}
