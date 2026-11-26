import { Link } from 'react-router-dom';
import { SEO } from '../components/SEO';

export function NotFoundPage() {
  return (
    <main id="main-content" className="wrap center-page">
      <SEO title="Page not found" description="This page does not exist." path="/404" noindex />
      <p className="eyebrow">Error 404</p>
      <h1 className="h1-page">Page not found</h1>
      <p className="lede">There is nothing at this address.</p>
      <Link to="/" className="btn btn-primary btn-lg">
        Go to the start page
      </Link>
    </main>
  );
}
