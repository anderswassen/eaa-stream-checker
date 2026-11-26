import { Link } from 'react-router-dom';
import { SEO } from '../components/SEO';
import { guides } from '../data/guides';

export function GuidesIndexPage() {
  return (
    <main id="main-content" className="wrap page">
      <SEO
        title="Guides to the European Accessibility Act for streaming services"
        description="Guides on the European Accessibility Act for streaming platforms: EN 301 549, HLS accessibility, captions, audio description and penalties."
        path="/guides"
      />

      <div className="page-head">
        <p className="eyebrow">Guides</p>
        <h1 className="h1-page">Guides for streaming services</h1>
        <p className="lede">
          Background on the European Accessibility Act and EN 301 549, written for people who run streaming services.
        </p>
      </div>

      <ul className="card-list" style={{ maxWidth: '52em' }}>
        {guides.map((guide) => (
          <li key={guide.slug}>
            <h2 className="name" style={{ margin: 0 }}>
              <Link to={`/guide/${guide.slug}`}>{guide.title}</Link>
            </h2>
            <p className="what">{guide.metaDescription}</p>
          </li>
        ))}
      </ul>

      <p style={{ margin: 0 }}>
        <Link to="/" className="btn btn-primary btn-lg">
          Run a check
        </Link>
      </p>
    </main>
  );
}
