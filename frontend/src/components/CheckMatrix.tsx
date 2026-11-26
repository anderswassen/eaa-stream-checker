import type { Clause, ClauseStatus, FrameworkInfo } from '../types/report';
import {
  GROUP_LABEL,
  GROUP_ORDER,
  STATUS_LABEL,
  STATUS_ORDER,
  checkAnchor,
  plural,
  referenceLabel,
} from '../lib/report';
import { StatusSquare } from './StatusBadge';

function summarise(clauses: Clause[]): string {
  const counts: Record<ClauseStatus, number> = {
    pass: 0,
    fail: 0,
    needs_review: 0,
    not_applicable: 0,
    not_tested: 0,
  };
  for (const c of clauses) counts[c.status]++;
  const parts: string[] = [];
  if (counts.pass) parts.push(`${counts.pass} passed`);
  if (counts.fail) parts.push(`${counts.fail} failed`);
  if (counts.needs_review) parts.push(`${counts.needs_review} ${plural(counts.needs_review, 'needs', 'need')} a person`);
  if (counts.not_applicable) parts.push(`${counts.not_applicable} ${plural(counts.not_applicable, 'does', 'do')} not apply`);
  if (counts.not_tested) parts.push(`${counts.not_tested} not tested`);
  return parts.join(', ');
}

interface CheckMatrixProps {
  clauses: Clause[];
  framework: FrameworkInfo;
  onJump: (clauseId: string) => void;
}

/** One square per check, grouped. Each square leads to that check in the full list. */
export function CheckMatrix({ clauses, framework, onJump }: CheckMatrixProps) {
  const groups = GROUP_ORDER.map((g) => ({
    id: g,
    clauses: clauses.filter((c) => c.group === g),
  })).filter((g) => g.clauses.length > 0);

  return (
    <section className="rsection" aria-labelledby="matrix-heading">
      <div className="rsection-head">
        <h2 id="matrix-heading" className="h2">
          All {clauses.length} checks, one square each
        </h2>
        <ul aria-label="Key" className="key">
          {STATUS_ORDER.map((s) => (
            <li key={s}>
              <StatusSquare status={s} small />
              {STATUS_LABEL[s]}
            </li>
          ))}
        </ul>
      </div>
      <div className="matrix">
        {groups.map((g) => (
          <div key={g.id} className="matrix-group">
            <div className="matrix-group-head">
              <h3>{GROUP_LABEL[g.id]}</h3>
              <span>
                {g.clauses.length} {plural(g.clauses.length, 'check', 'checks')}
              </span>
            </div>
            <ul className="matrix-cells" aria-label={`${GROUP_LABEL[g.id]}, each check`}>
              {g.clauses.map((c) => {
                const name = `${referenceLabel(c, framework)}: ${c.title}. ${STATUS_LABEL[c.status]}.`;
                return (
                  <li key={c.clauseId}>
                    <a
                      href={`#${checkAnchor(c.clauseId)}`}
                      className={`cell cell-${c.status}`}
                      aria-label={name}
                      title={name}
                      onClick={(e) => {
                        e.preventDefault();
                        onJump(c.clauseId);
                      }}
                    >
                      {c.status === 'fail' && (
                        <svg width="12" height="12" viewBox="0 0 10 10" aria-hidden="true">
                          <path d="M1 1l8 8M9 1l-8 8" strokeWidth="2" />
                        </svg>
                      )}
                      {c.status === 'not_tested' && (
                        <svg width="14" height="14" viewBox="0 0 10 10" aria-hidden="true">
                          <path d="M1 9l8-8" strokeWidth="1.5" />
                        </svg>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
            <p className="small">{summarise(g.clauses)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
