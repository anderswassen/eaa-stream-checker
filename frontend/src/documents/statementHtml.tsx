import type { ReactElement } from 'react';
import type { ScanReport } from '../types/report';
import { hostnameOf } from './helpers';
import type { DocDetails } from './details';
import { StatementDocument } from './StatementDocument';
import css from './documents.css?inline';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The web fonts are not available in a file opened from disk, so the file uses system fonts. */
const STANDALONE_CSS = `
html{-webkit-text-size-adjust:100%}
body{margin:0;background:#FAFAF8}
.eaa-doc{--ed-sans:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;--ed-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;min-height:100vh}
@media print{body{background:#FFFFFF}.eaa-doc{min-height:0}}
`;

export function safeFilePart(host: string): string {
  return host.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80) || 'site';
}

/**
 * A complete HTML5 file with the statement. The body comes from the same
 * component that is shown on screen, rendered by React, which escapes every value.
 */
export function buildStatementHtml(
  report: ScanReport,
  render: (element: ReactElement) => string,
  details?: DocDetails,
): string {
  const host = hostnameOf(report.url);
  const body = render(<StatementDocument report={report} details={details} />);
  // "</style" cannot occur in our own stylesheet, but never let it close the element.
  const style = `${css}\n${STANDALONE_CSS}`.replace(/<\/(style)/gi, '<\\/$1');
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>Accessibility statement for ${escapeHtml(host)} (draft)</title>`,
    '<meta name="generator" content="EAA Checker">',
    `<style>${style}</style>`,
    '</head>',
    '<body>',
    body,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

export function downloadStatementHtml(report: ScanReport, details?: DocDetails): void {
  void import('react-dom/server')
    .then(({ renderToStaticMarkup }) => {
      const html = buildStatementHtml(report, renderToStaticMarkup, details);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `accessibility-statement-${safeFilePart(hostnameOf(report.url))}.html`;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    })
    .catch((err: unknown) => {
      console.error('Could not build the accessibility statement file', err);
    });
}
