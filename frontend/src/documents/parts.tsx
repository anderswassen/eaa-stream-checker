import type { ReactNode } from 'react';
import type { Clause, ClauseStatus } from '../types/report';
import { refLabel, statusWords } from './helpers';
import { detail, detailInline } from './details';

/** The square used in the matrix, the key and the result column. Drawn as SVG so it prints without background graphics. */
export function Mark({ status, size = 13 }: { status: ClauseStatus; size?: number }) {
  let inner: ReactNode;
  switch (status) {
    case 'pass':
      inner = <rect width="13" height="13" rx="3" fill="#0E0F0E" />;
      break;
    case 'fail':
      inner = (
        <>
          <rect width="13" height="13" rx="3" fill="#C5311B" />
          <path d="M3.4 3.4l6.2 6.2M9.6 3.4l-6.2 6.2" stroke="#FFFFFF" strokeWidth="1.9" />
        </>
      );
      break;
    case 'needs_review':
      inner = <rect x="0.75" y="0.75" width="11.5" height="11.5" rx="2.25" fill="#FFD400" stroke="#0E0F0E" strokeWidth="1.5" />;
      break;
    case 'not_applicable':
      inner = <rect x="0.5" y="0.5" width="12" height="12" rx="2.5" fill="#FFFFFF" stroke="#767676" strokeWidth="1" />;
      break;
    default:
      inner = (
        <>
          <rect x="0.5" y="0.5" width="12" height="12" rx="2.5" fill="#FFFFFF" stroke="#0E0F0E" strokeWidth="1" />
          <path d="M1.6 11.4L11.4 1.6" stroke="#0E0F0E" strokeWidth="1.3" />
        </>
      );
  }
  return (
    <svg className="ed-mark" width={size} height={size} viewBox="0 0 13 13" aria-hidden="true" focusable="false">
      {inner}
    </svg>
  );
}

export function StatusLabel({ status }: { status: ClauseStatus }) {
  return (
    <span className={`ed-status ed-status--${status}`}>
      <Mark status={status} size={12} />
      <span>{statusWords(status)}</span>
    </span>
  );
}

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true" focusable="false">
      <rect width="34" height="34" rx="7" fill="#0E0F0E" />
      <rect x="7" y="17" width="20" height="4" rx="1" fill="#FFD400" />
      <rect x="10" y="24" width="14" height="4" rx="1" fill="#FFD400" />
    </svg>
  );
}

/** Reference of a clause: the number in the standard, or the name of the tool check. */
export function Ref({ clause, showToolId = false }: { clause: Clause; showToolId?: boolean }) {
  const r = refLabel(clause);
  return (
    <span className="ed-ref">
      <span className="ed-ref__line">{r.primary}</span>
      {showToolId && r.toolId ? <span className="ed-ref__line">{r.toolId}</span> : null}
      {r.secondary ? <span className="ed-ref__line ed-ref__line--2">{r.secondary}</span> : null}
    </span>
  );
}

/** A value the scan cannot know. The person fills it in. */
export function Blank({ children }: { children: string }) {
  return <span className="ed-blank">{`[${children}]`}</span>;
}

/** What the person typed, or the bracket placeholder while it is still empty. React escapes the value. */
export function Fill({ value, inline = false, children }: { value: string | undefined; inline?: boolean; children: string }) {
  const text = inline ? detailInline(value) : detail(value);
  return text ? <span className="ed-filled">{text}</span> : <Blank>{children}</Blank>;
}
