import type { ClauseStatus } from '../types/report';
import { STATUS_LABEL } from '../lib/report';

/**
 * The square used in the check matrix, its key and the list of checks.
 * Five states that differ in shape as well as colour.
 */
export function StatusSquare({ status, small }: { status: ClauseStatus; small?: boolean }) {
  return (
    <span aria-hidden="true" className={`cell cell-${status}${small ? ' cell-sm' : ''}`}>
      {status === 'fail' && (
        <svg width={small ? 8 : 12} height={small ? 8 : 12} viewBox="0 0 10 10">
          <path d="M1 1l8 8M9 1l-8 8" strokeWidth="2" />
        </svg>
      )}
      {status === 'not_tested' && (
        <svg width={small ? 10 : 14} height={small ? 10 : 14} viewBox="0 0 10 10">
          <path d="M1 9l8-8" strokeWidth="1.5" />
        </svg>
      )}
    </span>
  );
}

/** Square plus the status in words. Status is never shown by colour alone. */
export function StatusBadge({ status }: { status: ClauseStatus }) {
  return (
    <span className="status">
      <StatusSquare status={status} small />
      {STATUS_LABEL[status]}
    </span>
  );
}
