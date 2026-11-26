import { useState } from 'react';
import type { Suggestion } from '../lib/suggestions';

/** A code example behind a disclosure, with a copy button. */
export function CodeExample({ suggestion }: { suggestion: Suggestion }) {
  const [copied, setCopied] = useState(false);
  if (!suggestion.code) return null;
  const code = suggestion.code;

  function handleCopy() {
    navigator.clipboard?.writeText(code).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  }

  return (
    <details>
      <summary>Show the code example</summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
        <pre className="code" style={{ alignSelf: 'stretch' }} tabIndex={0} aria-label={`Code example: ${suggestion.title}`}>
          <code>{code}</code>
        </pre>
        <button type="button" onClick={handleCopy} className="btn btn-small">
          Copy the code
        </button>
        <span role="status" className="small">
          {copied ? 'Copied.' : ''}
        </span>
      </div>
    </details>
  );
}

/** "What to do" for one failed check, used in the full list. */
export function FixSuggestion({ suggestion }: { suggestion: Suggestion }) {
  return (
    <div className="issue-fix" style={{ alignSelf: 'stretch' }}>
      <span className="fix-title">What to do: {suggestion.title.toLowerCase()}</span>
      <p className="body-2">{suggestion.description}</p>
      <CodeExample suggestion={suggestion} />
    </div>
  );
}
