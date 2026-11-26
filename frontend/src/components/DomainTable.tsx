import { Link } from 'react-router-dom';
import type { DomainSummary } from '../api/client';
import { changeText, formatDate, rate } from '../lib/report';

interface DomainTableProps {
  domains: DomainSummary[];
  caption: string;
  captionHidden?: boolean;
  onRescan: (url: string) => void;
}

/** Owner only: one row per scanned domain. */
export function DomainTable({ domains, caption, captionHidden, onRescan }: DomainTableProps) {
  return (
    <div className="table-scroll" role="region" aria-label={caption} tabIndex={0}>
      <table className="table">
        <caption className={captionHidden ? 'visually-hidden' : undefined}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Domain</th>
            <th scope="col">Last scan</th>
            <th scope="col" className="r">
              Scans
            </th>
            <th scope="col" className="r">
              Pass rate
            </th>
            <th scope="col">Change</th>
            <th scope="col">Recent pass rates, oldest first</th>
            <th scope="col">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {domains.map((d) => (
            <tr key={d.domain}>
              <th scope="row">
                <Link to={`/history?domain=${encodeURIComponent(d.domain)}`}>{d.domain}</Link>
              </th>
              <td className="nowrap">{formatDate(d.lastScanAt)}</td>
              <td className="r">{d.scanCount}</td>
              <td className="r strong">
                {rate(d.latestScore)}
              </td>
              <td className="nowrap">{changeText(d.latestScore, d.previousScore)}</td>
              <td className="mono num" style={{ fontSize: 13, color: 'var(--text-2)' }}>
                {d.recentScores.length > 0 ? d.recentScores.join(', ') : 'None'}
              </td>
              <td>
                <span className="row-actions">
                  <button type="button" className="btn btn-small" onClick={() => onRescan(d.latestUrl)}>
                    Rescan<span className="visually-hidden">: {d.domain}</span>
                  </button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
