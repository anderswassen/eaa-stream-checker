import { useState } from 'react';
import type { Clause, FrameworkInfo } from '../types/report';
import { STATUS_LABEL, checkAnchor, numberWord, plural, referenceLabel } from '../lib/report';

interface ReviewEntry {
  done: boolean;
  note: string;
}

type ReviewState = Record<string, ReviewEntry>;

function storageKey(reportId: string): string {
  return `eaa_review_${reportId}`;
}

function load(reportId: string): ReviewState {
  try {
    const raw = localStorage.getItem(storageKey(reportId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ReviewState) : {};
  } catch {
    return {};
  }
}

function save(reportId: string, state: ReviewState): void {
  try {
    localStorage.setItem(storageKey(reportId), JSON.stringify(state));
  } catch {
    // The answers then last for this visit only
  }
}

interface ReviewChecklistProps {
  reportId: string;
  items: Clause[];
  framework: FrameworkInfo;
  onJump: (clauseId: string) => void;
}

/** Checks the tool could not decide. Ticks and notes are kept in this browser, per report. */
export function ReviewChecklist({ reportId, items, framework, onJump }: ReviewChecklistProps) {
  const [state, setState] = useState<ReviewState>(() => load(reportId));

  function update(clauseId: string, patch: Partial<ReviewEntry>) {
    setState((prev) => {
      const before: ReviewEntry = prev[clauseId] ?? { done: false, note: '' };
      const next = { ...prev, [clauseId]: { ...before, ...patch } };
      save(reportId, next);
      return next;
    });
  }

  const done = items.filter((c) => state[c.clauseId]?.done).length;

  return (
    <section className="rsection" aria-labelledby="review-heading">
      <h2 id="review-heading" className="h2">
        {numberWord(items.length)} {plural(items.length, 'thing', 'things')} only a person can decide
      </h2>
      <p className="body-2" style={{ maxWidth: '40em' }}>
        The tool cannot judge these. Tick them off as you go and add a note if you like. Your answers are kept in
        this browser for this report. {done} of {items.length} ticked.
      </p>
      <ul className="review-list">
        {items.map((c) => {
          const entry = state[c.clauseId];
          const id = `review-${c.clauseId}`;
          return (
            <li key={c.clauseId} className="review-item">
              <label htmlFor={id}>
                <input
                  id={id}
                  type="checkbox"
                  className="check"
                  checked={entry?.done ?? false}
                  onChange={(e) => update(c.clauseId, { done: e.target.checked })}
                />
                <span>{c.title}</span>
              </label>
              <div className="review-extra">
                <span className="ref">
                  {STATUS_LABEL[c.status]} · {referenceLabel(c, framework)}
                </span>
                {(c.helpText || c.findings[0]) && (
                  <p className="small">{c.helpText ?? c.findings[0].description}</p>
                )}
                <label htmlFor={`${id}-note`} className="visually-hidden">
                  Note for: {c.title}
                </label>
                <input
                  id={`${id}-note`}
                  type="text"
                  className="input input-small"
                  placeholder="Add a note"
                  value={entry?.note ?? ''}
                  onChange={(e) => update(c.clauseId, { note: e.target.value })}
                />
                <a
                  href={`#${checkAnchor(c.clauseId)}`}
                  className="small"
                  style={{ width: 'fit-content', padding: '6px 0' }}
                  onClick={(e) => {
                    e.preventDefault();
                    onJump(c.clauseId);
                  }}
                >
                  Show this check in the full list<span className="visually-hidden">: {c.title}</span>
                </a>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
