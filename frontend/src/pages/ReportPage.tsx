import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import type { Clause, ClauseStatus, Finding, ReportTrend, ScanReport } from '../types/report';
import { getComparison, getReport, getTrend } from '../api/client';
import type { ClauseChangeKind, ComparisonResponse } from '../api/client';
import { useAdmin } from '../contexts/admin';
import {
  GROUP_LABEL,
  GROUP_ORDER,
  bySeverity,
  checkAnchor,
  formatDate,
  formatDateTime,
  formatDuration,
  hostOf,
  plural,
  referenceLabel,
  worstSeverity,
} from '../lib/report';
import { suggestionFor } from '../lib/suggestions';
import { SEO } from '../components/SEO';
import { CheckMatrix } from '../components/CheckMatrix';
import { ChangeBadge, ClauseSection } from '../components/ClauseSection';
import { FilterBar } from '../components/FilterBar';
import { Findings } from '../components/Findings';
import { CodeExample } from '../components/FixSuggestion';
import { ReviewChecklist } from '../components/ReviewChecklist';

const START_HERE_LIMIT = 6;

const TREND_LABEL: Record<ReportTrend['trend'], string> = {
  improving: 'Improving',
  declining: 'Declining',
  stable: 'Unchanged',
  insufficient_data: 'Too few scans to tell',
};

type LoadState =
  | { id: string; report: ScanReport; error?: undefined }
  | { id: string; report?: undefined; error: string };

function verdictSub(report: ScanReport, failed: Clause[]): string {
  const { summary } = report;
  if (summary.verdict === 'no_failures_found') {
    const parts: string[] = [];
    if (summary.needsReview > 0) {
      parts.push(`${summary.needsReview} ${plural(summary.needsReview, 'item still needs', 'items still need')} a person`);
    }
    if (summary.notTested > 0) {
      parts.push(`${summary.notTested} ${plural(summary.notTested, 'was', 'were')} not tested`);
    }
    const open = parts.length > 0 ? `${parts.join(' and ')}. ` : '';
    return `${open}An automated scan cannot show that a service meets the law.`;
  }
  const inVideo = failed.filter((c) => c.category === 'video').length;
  const first = failed[0];
  const where =
    inVideo === 0
      ? 'All of them are on the web page.'
      : inVideo === failed.length
        ? 'All of them are in the video and player checks.'
        : `${inVideo} of them ${plural(inVideo, 'is', 'are')} in the video and player checks.`;
  return first ? `${where} Start with: ${first.title}.` : where;
}

export function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const admin = useAdmin();
  const [load, setLoad] = useState<LoadState | null>(null);
  const [trend, setTrend] = useState<{ id: string; data: ReportTrend } | null>(null);
  const [comparison, setComparison] = useState<{ id: string; data: ComparisonResponse } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const [statusFilter, setStatusFilter] = useState<Set<ClauseStatus>>(new Set());
  const [severityFilter, setSeverityFilter] = useState<Set<Finding['severity']>>(new Set());
  const [categoryFilter, setCategoryFilter] = useState<Set<Clause['category']>>(new Set());
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    getReport(id).then(
      (report) => {
        if (!cancelled) setLoad({ id, report });
      },
      () => {
        if (!cancelled) setLoad({ id, error: 'The report could not be loaded. It may have expired, or the address is wrong.' });
      },
    );
    getTrend(id).then(
      (data) => {
        if (!cancelled) setTrend({ id, data });
      },
      () => {},
    );
    getComparison(id).then(
      (data) => {
        if (!cancelled) setComparison({ id, data });
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const current = load && load.id === id ? load : null;
  const report = current?.report;
  const reportId = report?.id;

  useEffect(() => {
    if (reportId) headingRef.current?.focus({ preventScroll: true });
  }, [reportId]);

  if (current?.error) {
    return (
      <main id="main-content" className="wrap center-page">
        <SEO title="Report not available" description="This report could not be loaded." path={`/report/${id}`} noindex />
        <h1 className="h1-page">Report not available</h1>
        <p role="alert" className="lede">
          {current.error}
        </p>
        <Link to="/" className="btn btn-primary btn-lg">
          Run a new check
        </Link>
      </main>
    );
  }

  if (!report) {
    return (
      <main id="main-content" className="wrap center-page">
        <p role="status" className="lede">
          Loading the report.
        </p>
      </main>
    );
  }

  const { summary, framework } = report;
  const host = hostOf(report.url);
  const trendData = trend && trend.id === id ? trend.data : null;
  const cmp = comparison && comparison.id === id ? comparison.data : null;

  const changeMap = new Map<string, ClauseChangeKind>();
  if (cmp?.hasPrevious) {
    for (const c of cmp.changes) changeMap.set(c.clauseId, c.change);
  }

  const failed = report.clauses.filter((c) => c.status === 'fail').sort(bySeverity);
  const startHere = failed.slice(0, START_HERE_LIMIT);
  const forPerson = report.clauses.filter((c) => c.status === 'needs_review' || c.status === 'not_tested');

  const filtered = report.clauses.filter((c) => {
    if (statusFilter.size > 0 && !statusFilter.has(c.status)) return false;
    if (categoryFilter.size > 0 && !categoryFilter.has(c.category)) return false;
    if (severityFilter.size > 0) {
      if (c.status !== 'fail' && c.status !== 'needs_review') return false;
      if (!c.findings.some((f) => severityFilter.has(f.severity))) return false;
    }
    return true;
  });

  const previousDate = cmp?.previousScanDate ?? trendData?.previousScanDate ?? null;
  const pageCount = report.pagesScanned?.length ?? 1;
  const hasChanges = Boolean(cmp?.hasPrevious && cmp.changes.length > 0);
  const hasTrend = Boolean(trendData && trendData.scanCount > 1);
  const urlHasPath = report.url.replace(/^https?:\/\//, '').replace(/\/$/, '') !== host;

  function toggleOpen(clauseId: string) {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(clauseId)) next.delete(clauseId);
      else next.add(clauseId);
      return next;
    });
  }

  /** Open a check in the full list, make sure no filter hides it, and move there. */
  function jumpTo(clauseId: string) {
    flushSync(() => {
      setStatusFilter(new Set());
      setSeverityFilter(new Set());
      setCategoryFilter(new Set());
      setOpenIds((prev) => new Set(prev).add(clauseId));
    });
    const anchor = checkAnchor(clauseId);
    document.getElementById(anchor)?.scrollIntoView();
    document.getElementById(`${anchor}-toggle`)?.focus({ preventScroll: true });
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eaa-checker-${host}-${report!.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const changeGroups: { kind: ClauseChangeKind; label: string }[] = [
    { kind: 'regression', label: 'Passed before, fails now' },
    { kind: 'new_issue', label: 'New failure' },
    { kind: 'fixed', label: 'Failed before, fixed now' },
  ];

  return (
    <main id="main-content" className="wrap report">
      <SEO
        title={`Screening report for ${host}`}
        description={`Accessibility screening of ${host} against ${framework.standard}: ${summary.failed} failed, ${summary.passed} passed, ${summary.needsReview} need a person.`}
        path={`/report/${id}`}
        noindex
      />

      <section className="report-head" aria-labelledby="report-heading">
        <p className="eyebrow">Screening report · {formatDateTime(report.scannedAt)}</p>
        <h1 id="report-heading" ref={headingRef} tabIndex={-1} className="h1-page">
          {host}
        </h1>
        {urlHasPath && <p className="report-url">{report.url}</p>}
        <dl className="meta">
          <div>
            <dt>Framework</dt>
            <dd>
              {framework.label}, {framework.wcag}
            </dd>
          </div>
          <div>
            <dt>Pages</dt>
            <dd>{pageCount}</dd>
          </div>
          <div>
            <dt>Scan time</dt>
            <dd>{formatDuration(report.durationMs)}</dd>
          </div>
          {previousDate && (
            <div>
              <dt>Previous scan</dt>
              <dd>{formatDate(previousDate)}</dd>
            </div>
          )}
        </dl>
        {admin === 'owner' && (
          <p className="small">
            <Link to={`/history?domain=${encodeURIComponent(host)}`}>Previous scans of {host}</Link>
          </p>
        )}
      </section>

      <section aria-label="Verdict" className="verdict">
        <p className="verdict-main">
          <span className="verdict-number num">{summary.failed}</span>{' '}
          <span className="verdict-text">
            <span className="verdict-line">
              {summary.verdict === 'not_compliant'
                ? `${plural(summary.failed, 'check', 'checks')} failed. Not compliant.`
                : 'failed checks. No failures found by the automated checks.'}
            </span>{' '}
            <span className="verdict-sub">{verdictSub(report, failed)}</span>
          </span>
        </p>
        <div className="verdict-counts">
        <table className="verdict-table">
          <caption className="visually-hidden">Result of all {summary.totalChecks} checks</caption>
          <tbody>
            <tr>
              <th scope="row">Passed</th>
              <td>{summary.passed}</td>
            </tr>
            <tr className={summary.failed > 0 ? 'is-fail' : undefined}>
              <th scope="row">Failed</th>
              <td>{summary.failed}</td>
            </tr>
            <tr>
              <th scope="row">Needs a person</th>
              <td>{summary.needsReview}</td>
            </tr>
            <tr>
              <th scope="row">Does not apply</th>
              <td>{summary.notApplicable}</td>
            </tr>
            <tr>
              <th scope="row">Not tested</th>
              <td>{summary.notTested}</td>
            </tr>
            <tr className="is-muted">
              <th scope="row">Pass rate of what was tested</th>
              <td>{summary.passRate === null ? 'Nothing tested' : `${summary.passRate} %`}</td>
            </tr>
          </tbody>
        </table>
        </div>
      </section>

      {report.warnings && report.warnings.length > 0 && (
        <section className="rsection" aria-labelledby="warnings-heading">
          <h2 id="warnings-heading" className="h2">
            This scan was not complete
          </h2>
          <div className="notice">
            <p className="label-mono">
              {report.warnings.length} {plural(report.warnings.length, 'warning', 'warnings')}
            </p>
            <ul className="rule-list">
              {report.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {(hasChanges || hasTrend) && (
        <section className="rsection" aria-labelledby="changes-heading">
          <h2 id="changes-heading" className="h2">
            Since the previous scan
          </h2>
          {hasTrend && trendData && (
            <p className="body-2">
              Pass rate now{' '}
              <strong className="num">{trendData.latestScore === null ? 'not known' : `${trendData.latestScore} %`}</strong>
              {trendData.previousScore !== null && (
                <>
                  , before <strong className="num">{trendData.previousScore} %</strong>
                </>
              )}
              . Trend: <strong>{TREND_LABEL[trendData.trend]}</strong>. {trendData.scanCount} scans of this address so far
              {previousDate ? `, the previous one on ${formatDate(previousDate)}` : ''}.
            </p>
          )}
          {hasChanges && cmp && (
            <ul className="change-list">
              {changeGroups.map(({ kind, label }) => {
                const items = cmp.changes.filter((c) => c.change === kind);
                if (items.length === 0) return null;
                return (
                  <li key={kind}>
                    <ChangeBadge change={kind} />
                    <span className="strong">
                      {items.length} · {label}
                    </span>
                    {items.map((c) => {
                      const clause = report.clauses.find((x) => x.clauseId === c.clauseId);
                      return clause ? (
                        <a
                          key={c.clauseId}
                          href={`#${checkAnchor(c.clauseId)}`}
                          onClick={(e) => {
                            e.preventDefault();
                            jumpTo(c.clauseId);
                          }}
                        >
                          {clause.title}
                        </a>
                      ) : (
                        <span key={c.clauseId} className="ref">
                          {c.clauseId}
                        </span>
                      );
                    })}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <CheckMatrix clauses={report.clauses} framework={framework} onJump={jumpTo} />

      {failed.length > 0 && (
        <section className="rsection" aria-labelledby="start-heading">
          <h2 id="start-heading" className="h2">
            Start here
          </h2>
          <div className="issue-list">
          {startHere.map((clause) => {
            const severity = worstSeverity(clause);
            const suggestion = suggestionFor(clause);
            const first = clause.findings[0];
            const change = changeMap.get(clause.clauseId);
            const advice = clause.recommendation ?? suggestion?.description;
            return (
              <article key={clause.clauseId} className="issue">
                <div className="issue-main">
                  <div className="issue-tags">
                    <span className="badge badge-fail">Failed{severity ? ` · ${severity}` : ''}</span>
                    {change && <ChangeBadge change={change} />}
                    <span className="ref">{referenceLabel(clause, framework)}</span>
                  </div>
                  <h3 className="h3">{clause.title}</h3>
                  <p className="body-2">{first ? first.description : clause.helpText}</p>
                  {clause.findings.length > 0 && (
                    <details>
                      <summary>
                        Show the evidence ({clause.findings.length}{' '}
                        {plural(clause.findings.length, 'finding', 'findings')})
                        <span className="visually-hidden">: {clause.title}</span>
                      </summary>
                      <Findings clause={clause} />
                    </details>
                  )}
                </div>
                {(advice || suggestion) && (
                  <div className="issue-fix">
                    <span className="fix-title">What to do</span>
                    {advice && <p className="body-2">{advice}</p>}
                    {suggestion && <CodeExample suggestion={suggestion} />}
                  </div>
                )}
              </article>
            );
          })}
          </div>
          <p style={{ margin: 0 }}>
            <a href="#all" className="link-strong">
              {failed.length > startHere.length
                ? `See the other ${failed.length - startHere.length} ${plural(failed.length - startHere.length, 'failure', 'failures')} and all ${summary.totalChecks} checks`
                : `See all ${summary.totalChecks} checks`}
            </a>
          </p>
        </section>
      )}

      {forPerson.length > 0 && (
        <ReviewChecklist key={report.id} reportId={report.id} items={forPerson} framework={framework} onJump={jumpTo} />
      )}

      {report.pagesScanned && report.pagesScanned.length > 1 && (
        <section className="rsection" aria-labelledby="pages-heading">
          <h2 id="pages-heading" className="h2">
            Pages scanned
          </h2>
          <div className="table-scroll" role="region" aria-labelledby="pages-heading" tabIndex={0}>
            <table className="table">
              <caption className="visually-hidden">Pages scanned and the rule violations found on each</caption>
              <thead>
                <tr>
                  <th scope="col">Page</th>
                  <th scope="col">Address</th>
                  <th scope="col" className="r">
                    Violations
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.pagesScanned.map((page) => (
                  <tr key={page.url}>
                    <th scope="row">{page.title || 'Untitled page'}</th>
                    <td className="url mono">
                      {page.url}
                    </td>
                    <td className="r">{page.violationCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section id="all" className="rsection" aria-labelledby="all-heading">
        <h2 id="all-heading" className="h2">
          All {summary.totalChecks} checks
        </h2>
        <p className="body-2" style={{ maxWidth: '40em' }}>
          Checked against {framework.standard}. Checks marked Player check or Stream check are the tool&apos;s own.
          They are not clauses of the standard.
        </p>
        <FilterBar
          clauses={report.clauses}
          shown={filtered.length}
          statusFilter={statusFilter}
          severityFilter={severityFilter}
          categoryFilter={categoryFilter}
          onStatusChange={setStatusFilter}
          onSeverityChange={setSeverityFilter}
          onCategoryChange={setCategoryFilter}
        />
        <div className="check-groups">
          {GROUP_ORDER.map((g) => {
            const items = filtered.filter((c) => c.group === g);
            if (items.length === 0) return null;
            return (
              <div key={g}>
                <h3 className="group-title">
                  {GROUP_LABEL[g]}
                  <span>
                    {items.length} {plural(items.length, 'check', 'checks')}
                  </span>
                </h3>
                {items.map((clause) => (
                  <ClauseSection
                    key={clause.clauseId}
                    clause={clause}
                    framework={framework}
                    change={changeMap.get(clause.clauseId)}
                    open={openIds.has(clause.clauseId)}
                    onToggle={() => toggleOpen(clause.clauseId)}
                  />
                ))}
              </div>
            );
          })}
          {filtered.length === 0 && <p className="body-2">No checks match the filters.</p>}
        </div>
      </section>

      <section className="rsection no-print" aria-labelledby="take-heading">
        <h2 id="take-heading" className="h2">
          Take it with you
        </h2>
        <div className="actions">
          <Link to={`/report/${report.id}/print`} className="btn btn-lg btn-primary">
            Screening report, PDF
          </Link>
          <Link to={`/report/${report.id}/acr`} className="btn btn-lg">
            Conformance report (VPAT)
          </Link>
          <Link to={`/report/${report.id}/statement`} className="btn btn-lg">
            Accessibility statement draft
          </Link>
          <button type="button" onClick={handleExportJson} className="btn btn-lg">
            Raw results, JSON
          </button>
        </div>
        <p className="small">
          An automated screening. It does not prove that a service complies with the law. Report id{' '}
          <span className="mono">{report.id}</span>.
        </p>
      </section>
    </main>
  );
}
