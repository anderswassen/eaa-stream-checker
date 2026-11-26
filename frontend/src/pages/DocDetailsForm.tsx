import { useState } from 'react';
import type { DocDetailKey, DocDetails } from '../documents';

interface Field {
  key: DocDetailKey;
  label: string;
  hint?: string;
  type?: 'text' | 'email' | 'tel' | 'url';
  inputMode?: 'numeric';
  autoComplete?: string;
  wide?: boolean;
}

const ORGANISATION: Field = { key: 'organisation', label: 'Organisation name', autoComplete: 'organization' };
const EMAIL: Field = { key: 'contactEmail', label: 'Contact email', type: 'email', autoComplete: 'email' };
const MANUAL: Field = {
  key: 'manualTesting',
  label: 'Manual testing',
  hint: 'What a person tested, written to complete a sentence. For example: keyboard and screen reader tests of the player in November 2026',
  wide: true,
};

const STATEMENT_FIELDS: Field[] = [
  ORGANISATION,
  { key: 'productName', label: 'Service name' },
  { key: 'statementDate', label: 'Date the statement was prepared', hint: 'For example: 26 November 2026' },
  { key: 'reviewDate', label: 'Date of last review', hint: 'Leave empty to use the date above' },
  MANUAL,
  { key: 'plannedFixDate', label: 'Planned fix date', hint: 'Printed on every row of the table. Adjust single rows after download.' },
  { key: 'responseDays', label: 'Working days to answer', hint: 'A number, for example 5', inputMode: 'numeric' },
  EMAIL,
  { key: 'contactPhone', label: 'Contact phone', type: 'tel', autoComplete: 'tel' },
];

const STATEMENT_EU: Field[] = [
  { key: 'authorityName', label: 'Supervisory authority' },
  { key: 'authorityUrl', label: 'Link to the authority', hint: 'Starts with https://', type: 'url' },
];

const STATEMENT_ADA: Field[] = [
  { key: 'contactName', label: 'Contact person or team' },
  { key: 'complaintContact', label: 'ADA coordinator or complaint contact', hint: 'Name and how to reach them' },
];

const ACR_FIELDS: Field[] = [
  ORGANISATION,
  { key: 'productName', label: 'Product name' },
  { key: 'productVersion', label: 'Product version', hint: 'Optional' },
  { key: 'contactName', label: 'Contact name', autoComplete: 'name' },
  EMAIL,
  { key: 'productDescription', label: 'Product description', hint: 'One sentence about the service', wide: true },
  MANUAL,
  { key: 'notes', label: 'Other notes', hint: 'Optional', wide: true },
];

function fieldsFor(kind: 'acr' | 'statement', ada: boolean): Field[] {
  if (kind === 'acr') return ACR_FIELDS;
  return [...STATEMENT_FIELDS, ...(ada ? STATEMENT_ADA : STATEMENT_EU)];
}

interface Props {
  kind: 'acr' | 'statement';
  ada: boolean;
  details: DocDetails;
  /** Open the first time. Closed once details exist in this browser. */
  initiallyOpen: boolean;
  onChange: (next: DocDetails) => void;
}

/** The details a scan cannot know. Shown above the document, never printed. */
export function DocDetailsForm({ kind, ada, details, initiallyOpen, onChange }: Props) {
  const [open, setOpen] = useState(initiallyOpen);
  const fields = fieldsFor(kind, ada);

  return (
    <section className="wrap doc-details no-print" aria-label="Your details">
      <details className="doc-details-box" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>Your details</summary>
        <form className="doc-details-form" onSubmit={(e) => e.preventDefault()}>
          <p className="small">Typed here, shown in the document. Saved in this browser only, never sent to us.</p>
          <div className="doc-details-grid">
            {fields.map((f) => {
              const id = `dd-${f.key}`;
              return (
                <div key={f.key} className={f.wide ? 'doc-field doc-field-wide' : 'doc-field'}>
                  <label htmlFor={id}>{f.label}</label>
                  <input
                    id={id}
                    type={f.type ?? 'text'}
                    inputMode={f.inputMode}
                    autoComplete={f.autoComplete ?? 'off'}
                    className="input input-small"
                    maxLength={2000}
                    value={details[f.key] ?? ''}
                    onChange={(e) => onChange({ ...details, [f.key]: e.target.value })}
                    aria-describedby={f.hint ? `${id}-hint` : undefined}
                  />
                  {f.hint && (
                    <span id={`${id}-hint`} className="small">
                      {f.hint}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="actions">
            <button type="button" className="btn" onClick={() => onChange({})}>
              Clear
            </button>
          </div>
        </form>
      </details>
    </section>
  );
}
