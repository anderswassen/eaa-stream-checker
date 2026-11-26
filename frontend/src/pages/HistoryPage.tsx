import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getHistory, getRecentDomains, getVersion } from '../api/client';
import type { DomainSummary, HistoryResponse } from '../api/client';
import { useAdmin } from '../contexts/admin';
import { changeText, formatDateTime, formatDuration, plural, rate } from '../lib/report';
import { DomainTable } from '../components/DomainTable';
import { SEO } from '../components/SEO';
import { NotFoundPage } from './NotFoundPage';

/** Owner only. Without a valid key this address shows the normal not-found page. */
export function HistoryPage() {
  const admin = useAdmin();
  const [searchParams] = useSearchParams();
  if (admin === 'checking') {
    return <main id="main-content" className="wrap center-page" aria-busy="true" />;
  }
  if (admin !== 'owner') return <NotFoundPage />;
  return <OwnerHistory key={searchParams.toString()} />;
}

type View =
  | { key: string; kind: 'domains'; domains: DomainSummary[] }
  | { key: string; kind: 'detail'; history: HistoryResponse }
  | { key: string; kind: 'no-database' }
  | { key: string; kind: 'error' };

function OwnerHistory() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const domain = searchParams.get('domain');
  const url = searchParams.get('url');
  const key = domain ? `d:${domain}` : url ? `u:${url}` : 'overview';

  const [view, setView] = useState<View | null>(null);
  const [search, setSearch] = useState(domain ?? url ?? '');

  useEffect(() => {
    let cancelled = false;
    const show = (v: View) => {
      if (!cancelled) setView(v);
    };
    const load: Promise<View> =
      domain || url
        ? getHistory({ ...(domain ? { domain } : { url: url ?? undefined }), limit: 50 }).then((history) => ({
            key,
            kind: 'detail',
            history,
          }))
        : getRecentDomains(50).then((data) => ({ key, kind: 'domains', domains: data.domains }));

    load.then(show, async () => {
      // Tell a missing database apart from other failures
      try {
        const version = await getVersion();
        show(version.persistence === 'postgresql' ? { key, kind: 'error' } : { key, kind: 'no-database' });
      } catch {
        show({ key, kind: 'error' });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [domain, url, key]);

  const current = view && view.key === key ? view : null;

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    const q = search.trim();
    if (!q) {
      navigate('/history');
      return;
    }
    const isUrl = q.includes('://') || q.includes('/');
    navigate(
      isUrl
        ? `/history?url=${encodeURIComponent(q.startsWith('http') ? q : `https://${q}`)}`
        : `/history?domain=${encodeURIComponent(q)}`,
    );
  }

  function handleRescan(target: string) {
    navigate(`/?scan=${encodeURIComponent(target)}`);
  }

  const detail = current?.kind === 'detail' ? current.history : null;
  const showsUrlColumn = Boolean(detail?.domain);

  return (
    <main id="main-content" className="wrap page">
      <SEO title="Scan history" description="Earlier scans, by domain." path="/history" noindex />

      <div className="page-head">
        <p className="eyebrow">Owner only</p>
        <h1 className="h1-page">Scan history</h1>
        <p className="lede">Every stored scan, by domain. The pass rate is passed checks out of the checks that were tested.</p>
      </div>

      <form onSubmit={handleSearch} className="scan-form" style={{ marginTop: 0, maxWidth: 640 }} role="search">
        <label htmlFor="history-search" className="field-label">
          Domain or full address
        </label>
        <div className="scan-form-row">
          <input
            id="history-search"
            type="text"
            className="input"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="submit" className="btn">
            Show scans
          </button>
        </div>
      </form>

      {!current && (
        <p role="status" className="body-2">
          Loading.
        </p>
      )}

      {current?.kind === 'error' && (
        <p role="alert" className="field-error">
          The history could not be loaded.
        </p>
      )}

      {current?.kind === 'no-database' && (
        <div className="notice" style={{ maxWidth: '46em' }}>
          <p className="strong">History needs a database.</p>
          <p className="body-2">
            The server is keeping scans in memory only. Set DATABASE_URL to a PostgreSQL database to store them.
          </p>
        </div>
      )}

      {current?.kind === 'domains' && (
        <section aria-labelledby="domains-heading" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 id="domains-heading" className="h2">
            All scanned domains
          </h2>
          {current.domains.length === 0 ? (
            <p className="body-2">
              No scans are stored yet. <Link to="/">Run the first check</Link>.
            </p>
          ) : (
            <DomainTable
              domains={current.domains}
              caption={`${current.domains.length} ${plural(current.domains.length, 'domain', 'domains')}, most recent first`}
              onRescan={handleRescan}
            />
          )}
        </section>
      )}

      {detail && (
        <section aria-labelledby="detail-heading" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ margin: 0 }}>
            <Link to="/history" className="link-strong">
              Back to all domains
            </Link>
          </p>
          <h2 id="detail-heading" className="h2" style={{ overflowWrap: 'anywhere' }}>
            {detail.domain ?? detail.url}
          </h2>
          {detail.scans.length === 0 ? (
            <p className="body-2">No completed scans were found.</p>
          ) : (
            <div className="table-scroll" role="region" aria-labelledby="detail-heading" tabIndex={0}>
              <table className="table">
                <caption>
                  {detail.scanCount} {plural(detail.scanCount, 'scan', 'scans')}, newest first
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    {showsUrlColumn && <th scope="col">Address</th>}
                    <th scope="col" className="r">
                      Pass rate
                    </th>
                    <th scope="col">Change</th>
                    <th scope="col" className="r">
                      Passed
                    </th>
                    <th scope="col" className="r">
                      Failed
                    </th>
                    <th scope="col" className="r">
                      Needs a person
                    </th>
                    <th scope="col" className="r">
                      Scan time
                    </th>
                    <th scope="col">
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {detail.scans.map((scan, i) => {
                    const older = detail.scans[i + 1];
                    const scanUrl = scan.url ?? detail.url ?? '';
                    const when = formatDateTime(scan.scannedAt);
                    return (
                      <tr key={scan.id}>
                        <th scope="row" style={{ minWidth: 130 }}>
                          {when}
                        </th>
                        {showsUrlColumn && (
                          <td className="url mono">
                            {scan.url}
                          </td>
                        )}
                        <td className="r strong">
                          {rate(scan.score)}
                        </td>
                        <td className="nowrap">{older ? changeText(scan.score, older.score) : 'First scan'}</td>
                        <td className="r">{scan.passed}</td>
                        <td className="r">{scan.failed}</td>
                        <td className="r">{scan.needsReview}</td>
                        <td className="r">{formatDuration(scan.durationMs)}</td>
                        <td>
                          <span className="row-actions">
                            <Link to={`/report/${scan.id}`} className="link-strong">
                              Report<span className="visually-hidden"> from {when}</span>
                            </Link>
                            {scanUrl && (
                              <button type="button" className="btn btn-small" onClick={() => handleRescan(scanUrl)}>
                                Rescan<span className="visually-hidden">: {scanUrl}</span>
                              </button>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
