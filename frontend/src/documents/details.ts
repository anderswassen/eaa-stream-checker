/**
 * The details a scan cannot know: who publishes the service, how to reach them,
 * which authority supervises them. The person types them once in the browser.
 * They are kept in localStorage and are never sent to the server.
 */
export interface DocDetails {
  /** Organisation that provides the service. */
  organisation?: string;
  /** Name of the product or service. */
  productName?: string;
  /** Version of the product, printed after the name in the ACR. */
  productVersion?: string;
  /** One sentence about the service (ACR). */
  productDescription?: string;
  /** Contact person or team. */
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  /** Working days within which feedback is answered (statement). */
  responseDays?: string;
  /** Other notes (ACR). */
  notes?: string;
  /** What was tested by hand. */
  manualTesting?: string;
  /** Supervisory authority (statement, EU frameworks). */
  authorityName?: string;
  authorityUrl?: string;
  /** ADA coordinator or complaint contact (statement, ADA framework). */
  complaintContact?: string;
  /** Date the statement was prepared. */
  statementDate?: string;
  /** Date the statement was last reviewed. Falls back to statementDate. */
  reviewDate?: string;
  /** Planned-fix date printed on every row of the statement's table. */
  plannedFixDate?: string;
}

export type DocDetailKey = keyof DocDetails;

export const DOC_DETAIL_KEYS: readonly DocDetailKey[] = [
  'organisation',
  'productName',
  'productVersion',
  'productDescription',
  'contactName',
  'contactEmail',
  'contactPhone',
  'responseDays',
  'notes',
  'manualTesting',
  'authorityName',
  'authorityUrl',
  'complaintContact',
  'statementDate',
  'reviewDate',
  'plannedFixDate',
];

export const DETAILS_STORAGE_KEY = 'eaa_doc_details';

const MAX_LENGTH = 2000;

/** The trimmed value, or undefined when nothing was typed. */
export function detail(value: string | undefined | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** For a value that sits inside a sentence which ends with its own full stop. */
export function detailInline(value: string | undefined | null): string | undefined {
  return detail(detail(value)?.replace(/[.\s]+$/, ''));
}

/** The address, only when it can safely become a link. */
export function httpUrl(value: string | undefined | null): string | undefined {
  const v = detail(value);
  return v && /^https?:\/\//i.test(v) ? v : undefined;
}

export function hasDetails(details: DocDetails | undefined | null): boolean {
  return !!details && DOC_DETAIL_KEYS.some((key) => detail(details[key]) !== undefined);
}

/** Keeps the known keys that hold text. Everything else in storage is ignored. */
function sanitize(raw: unknown): DocDetails {
  const out: DocDetails = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const record = raw as Record<string, unknown>;
  for (const key of DOC_DETAIL_KEYS) {
    const value = record[key];
    if (typeof value === 'string' && value !== '') out[key] = value.slice(0, MAX_LENGTH);
  }
  return out;
}

/** One set of details for every report. Returns {} when storage is missing, blocked or corrupt. */
export function loadDetails(): DocDetails {
  try {
    const raw = window.localStorage.getItem(DETAILS_STORAGE_KEY);
    return raw ? sanitize(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

/** Saves the details, or removes the entry when all of them are empty. Never throws. */
export function saveDetails(details: DocDetails): void {
  try {
    const clean = sanitize(details);
    if (hasDetails(clean)) window.localStorage.setItem(DETAILS_STORAGE_KEY, JSON.stringify(clean));
    else window.localStorage.removeItem(DETAILS_STORAGE_KEY);
  } catch {
    // Private mode or a full quota: the details then live for this page view only.
  }
}
