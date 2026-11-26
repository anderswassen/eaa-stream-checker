import type { Clause, FrameworkInfo } from '../types/report';
import type { ClauseChangeKind } from '../api/client';
import { checkAnchor, referenceLabel } from '../lib/report';
import { suggestionFor } from '../lib/suggestions';
import { StatusBadge } from './StatusBadge';
import { Findings } from './Findings';
import { FixSuggestion } from './FixSuggestion';

const CHANGE_LABEL: Record<ClauseChangeKind, string> = {
  regression: 'Regression',
  fixed: 'Fixed',
  new_issue: 'New',
};

export function ChangeBadge({ change }: { change: ClauseChangeKind }) {
  const cls = change === 'fixed' ? 'badge-solid' : change === 'regression' ? 'badge-fail' : 'badge-yellow';
  return (
    <span className={`badge ${cls}`}>
      {CHANGE_LABEL[change]}
      <span className="visually-hidden"> since the previous scan</span>
    </span>
  );
}

interface ClauseSectionProps {
  clause: Clause;
  framework: FrameworkInfo;
  change?: ClauseChangeKind;
  open: boolean;
  onToggle: () => void;
}

/** One check in the full list: a row that opens to show findings and advice. */
export function ClauseSection({ clause, framework, change, open, onToggle }: ClauseSectionProps) {
  const anchor = checkAnchor(clause.clauseId);
  const panelId = `${anchor}-panel`;
  const suggestion = clause.status === 'fail' ? suggestionFor(clause) : null;
  const hasBody =
    Boolean(clause.helpText) || clause.findings.length > 0 || Boolean(clause.recommendation) || suggestion !== null;

  return (
    <div className="check-row" id={anchor}>
      <h4>
        <button
          type="button"
          id={`${anchor}-toggle`}
          className="check-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <StatusBadge status={clause.status} />
          <span className="check-text">
            <span className="check-line">
              <span className="check-title">{clause.title}</span>
              {change && <ChangeBadge change={change} />}
            </span>
            <span className="ref">{referenceLabel(clause, framework)}</span>
          </span>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path
              d={open ? 'M2 9l5-5 5 5' : 'M2 5l5 5 5-5'}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
          </svg>
        </button>
      </h4>
      {open && (
        <div id={panelId} className="check-panel">
          {clause.helpText && <p className="body-2">{clause.helpText}</p>}
          {clause.wcag22Only && (
            <p className="small">This criterion is new in WCAG 2.2.</p>
          )}
          <Findings clause={clause} />
          {clause.recommendation && (
            <p className="body-2">
              <span style={{ fontWeight: 600, color: 'var(--ink)' }}>Recommendation: </span>
              {clause.recommendation}
            </p>
          )}
          {suggestion && <FixSuggestion suggestion={suggestion} />}
          {!hasBody && <p className="small">Nothing more was recorded for this check.</p>}
        </div>
      )}
    </div>
  );
}
