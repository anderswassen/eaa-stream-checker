import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useParams } from 'react-router-dom';
import type { ScanReport } from '../types/report';
import { getReport } from '../api/client';
import { hostOf, isoDay } from '../lib/report';
import {
  AcrDocument,
  ReportDocument,
  StatementDocument,
  downloadStatementHtml,
  hasDetails,
  loadDetails,
  saveDetails,
} from '../documents';
import type { DocDetails } from '../documents';
import { frameworkOf, isAda } from '../documents/helpers';
import { DocDetailsForm } from './DocDetailsForm';

type DocumentKind = 'report' | 'acr' | 'statement';

const TITLES: Record<DocumentKind, string> = {
  report: 'Accessibility screening report',
  acr: 'Accessibility conformance report',
  statement: 'Accessibility statement draft',
};

type LoadState = { id: string; report?: ScanReport; failed?: boolean };

/**
 * A document on a bare page: no site header or footer, only a small toolbar
 * that is hidden in print. The browser's own print dialog makes the PDF.
 */
export function DocumentPage({ kind }: { kind: DocumentKind }) {
  const { id } = useParams<{ id: string }>();
  const [load, setLoad] = useState<LoadState | null>(null);
  // Typed by the person, kept in this browser only. One set for every report.
  const [details, setDetails] = useState<DocDetails>(loadDetails);
  const [hadDetails] = useState(() => hasDetails(details));
  const changeDetails = (next: DocDetails) => {
    setDetails(next);
    saveDetails(next);
  };

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    getReport(id).then(
      (report) => {
        if (!cancelled) setLoad({ id, report });
      },
      () => {
        if (!cancelled) setLoad({ id, failed: true });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const current = load && load.id === id ? load : null;
  const report = current?.report;

  // The document title becomes the suggested file name in "Save as PDF".
  const title = report
    ? `${TITLES[kind]} - ${hostOf(report.url)} - ${isoDay(report.scannedAt)}`
    : `${TITLES[kind]} | EAA Checker`;

  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <nav className="doc-toolbar no-print" aria-label="Document tools">
        <div className="wrap doc-toolbar-inner">
          <Link to={`/report/${id}`} className="btn">
            Back to the report
          </Link>
          {report && (
            <div className="actions">
              {kind === 'statement' && (
                <button type="button" className="btn" onClick={() => downloadStatementHtml(report, details)}>
                  Download as HTML
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                Print or save as PDF
              </button>
            </div>
          )}
        </div>
      </nav>

      <main id="main-content" className="doc-stage">
        {current?.failed && (
          <div className="wrap center-page">
            <h1 className="h1-page">Document not available</h1>
            <p role="alert" className="lede">
              The report could not be loaded. It may have expired, or the address is wrong.
            </p>
          </div>
        )}
        {!current && (
          <div className="wrap center-page">
            <p role="status" className="lede">
              Loading the document.
            </p>
          </div>
        )}
        {report && kind !== 'report' && (
          <DocDetailsForm
            kind={kind}
            ada={isAda(frameworkOf(report))}
            details={details}
            initiallyOpen={!hadDetails}
            onChange={changeDetails}
          />
        )}
        {report && kind === 'report' && <ReportDocument report={report} />}
        {report && kind === 'acr' && <AcrDocument report={report} details={details} />}
        {report && kind === 'statement' && <StatementDocument report={report} details={details} />}
      </main>
    </>
  );
}
