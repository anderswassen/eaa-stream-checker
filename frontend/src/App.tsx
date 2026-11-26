import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Link, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { ScanPage } from './pages/ScanPage';
import { ReportPage } from './pages/ReportPage';
import { HelpPage } from './pages/HelpPage';
import { HistoryPage } from './pages/HistoryPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { AccessibilityPage } from './pages/AccessibilityPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { Logo } from './components/Logo';
import { ThemeProvider } from './contexts/ThemeContext';
import { useTheme } from './contexts/theme';
import { AdminProvider } from './contexts/AdminContext';
import { useAdmin } from './contexts/admin';
import { APP_VERSION } from './version';

const GuidePage = lazy(() => import('./pages/GuidePage').then((m) => ({ default: m.GuidePage })));
const GuidesIndexPage = lazy(() =>
  import('./pages/GuidesIndexPage').then((m) => ({ default: m.GuidesIndexPage })),
);
const DocumentPage = lazy(() =>
  import('./pages/DocumentPage').then((m) => ({ default: m.DocumentPage })),
);

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" onClick={toggleTheme} className="theme-toggle">
      <span className="visually-hidden">Switch to the </span>
      {next === 'dark' ? 'Dark' : 'Light'}
      <span className="visually-hidden"> theme</span>
    </button>
  );
}

/** Moves to the top on a new page, or to the target of a hash link such as /#checks. */
function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) {
        el.scrollIntoView();
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

function Shell() {
  const admin = useAdmin();
  const { pathname } = useLocation();
  const onReport = pathname.startsWith('/report/');

  return (
    <div className="app">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="wrap site-header-inner">
          <Link to="/" className="brand">
            <Logo />
            EAA Checker
          </Link>
          <nav aria-label="Main" className="site-nav">
            {onReport ? (
              <Link to="/" className="btn">
                New check
              </Link>
            ) : (
              <>
                <Link to="/#checks" className="nav-link">
                  What it checks
                </Link>
                <NavLink to="/guides" className="nav-link">
                  Guides
                </NavLink>
                <NavLink to="/help" className="nav-link">
                  Help
                </NavLink>
              </>
            )}
            {admin === 'owner' && (
              <NavLink to="/history" className="nav-link">
                History
              </NavLink>
            )}
            <span className="site-nav-tools">
              <ThemeToggle />
              <span className="version">v{APP_VERSION}</span>
            </span>
          </nav>
        </div>
      </header>

      <Suspense fallback={<main id="main-content" className="wrap center-page" />}>
        <Outlet />
      </Suspense>

      <footer className="site-footer">
        <div className="wrap site-footer-inner">
          <span>
            Questions: <a href="mailto:info@eaachecker.net">info@eaachecker.net</a>
          </span>
          <span className="site-footer-links">
            <Link to="/privacy">Privacy</Link>
            <Link to="/accessibility">Accessibility of this site</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AdminProvider>
        <BrowserRouter>
          <ScrollManager />
          <Routes>
            {/* Documents: bare pages without the site header and footer */}
            <Route
              path="/report/:id/print"
              element={
                <Suspense fallback={null}>
                  <DocumentPage kind="report" />
                </Suspense>
              }
            />
            <Route
              path="/report/:id/acr"
              element={
                <Suspense fallback={null}>
                  <DocumentPage kind="acr" />
                </Suspense>
              }
            />
            <Route
              path="/report/:id/statement"
              element={
                <Suspense fallback={null}>
                  <DocumentPage kind="statement" />
                </Suspense>
              }
            />

            <Route element={<Shell />}>
              <Route path="/" element={<ScanPage />} />
              <Route path="/report/:id" element={<ReportPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/help" element={<HelpPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/accessibility" element={<AccessibilityPage />} />
              <Route path="/guides" element={<GuidesIndexPage />} />
              <Route path="/guide/:slug" element={<GuidePage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AdminProvider>
    </ThemeProvider>
  );
}
