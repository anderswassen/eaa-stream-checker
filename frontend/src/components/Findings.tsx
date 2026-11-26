import type { Clause } from '../types/report';

/** Every finding of a check: what was found, where, the evidence and a screenshot if there is one. */
export function Findings({ clause }: { clause: Clause }) {
  if (clause.findings.length === 0) return null;
  const isIssue = clause.status === 'fail' || clause.status === 'needs_review';
  return (
    <div>
      {clause.findings.map((finding, i) => (
        <div key={i} className="finding">
          <p className="body-2">
            {isIssue && (
              <>
                <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{finding.severity}</span>
                {': '}
              </>
            )}
            {finding.description}
          </p>
          {finding.pageUrl && <p className="finding-source">Found on {finding.pageUrl}</p>}
          {finding.evidence && (
            <pre className="code code-wrap" tabIndex={0} aria-label="Evidence">
              <code>{finding.evidence}</code>
            </pre>
          )}
          {finding.screenshot && (
            <details>
              <summary>Show the screenshot</summary>
              <img
                className="shot"
                src={finding.screenshot}
                loading="lazy"
                alt={`Screenshot of the element this finding is about: ${finding.description}`}
              />
            </details>
          )}
        </div>
      ))}
    </div>
  );
}
