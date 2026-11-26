import type { ReactNode } from 'react';

/** Renders **bold** inside a line of guide text. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  );
}

/**
 * The guides are written as plain text with blank lines between blocks,
 * "- " for list items, "1. " for numbered items and **bold**.
 */
export function GuideText({ content }: { content: string }) {
  const blocks = content.split('\n\n');
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split('\n').filter((l) => l.trim() !== '');
        if (lines.length > 0 && lines.every((l) => l.startsWith('- '))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.slice(2))}</li>
              ))}
            </ul>
          );
        }
        if (lines.length > 0 && lines.every((l) => /^\d+\.\s/.test(l))) {
          return (
            <ol key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\d+\.\s/, ''))}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={i} style={{ whiteSpace: 'pre-line' }}>
            {inline(block)}
          </p>
        );
      })}
    </>
  );
}
