import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { pingApi } from '../api/client';
import { PixelOffice } from './PixelOffice';

interface AppShellProps {
  children: React.ReactNode;
  showOffice?: boolean;
}

export function AppShell({ children, showOffice = true }: AppShellProps) {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const [apiDown, setApiDown] = useState(false);

  useEffect(() => {
    pingApi().then((ok) => setApiDown(!ok));
  }, []);

  return (
    <div className="app-shell">
      {apiDown && (
        <div className="banner banner--warn" role="alert">
          API unreachable — hard-refresh (Cmd+Shift+R) or confirm Cloudflare Access login.{' '}
          <a href="/api/health" target="_blank" rel="noreferrer">
            Test API
          </a>
          .
        </div>
      )}
      <header className="app-header">
        <div className="app-header__brand">
          <Link to="/" className="app-header__logo">
            <span className="app-header__logo-icon" aria-hidden>
              ◆
            </span>
            One Man Co.
          </Link>
          <p className="app-header__tagline">Your pixel AI company HQ</p>
        </div>
        <nav className="app-header__nav" aria-label="Main">
          <Link to="/" className={isHome ? 'nav-link nav-link--active' : 'nav-link'}>
            Office
          </Link>
          <Link
            to="/start"
            className={
              location.pathname === '/start' || location.pathname === '/projects/new'
                ? 'nav-link nav-link--active'
                : 'nav-link'
            }
          >
            New idea
          </Link>
          <Link
            to="/settings"
            className={location.pathname === '/settings' ? 'nav-link nav-link--active' : 'nav-link'}
          >
            GPT
          </Link>
        </nav>
      </header>

      {showOffice && location.pathname === '/' && (
        <section className="office-hero">
          <PixelOffice ambient />
        </section>
      )}

      <main className="app-main">{children}</main>

      <nav className="mobile-nav" aria-label="Mobile">
        <Link to="/" className={`mobile-nav__item ${isHome ? 'mobile-nav__item--active' : ''}`}>
          <span className="mobile-nav__icon">⌂</span>
          Office
        </Link>
        <Link
          to="/start"
          className={`mobile-nav__item ${
            location.pathname === '/start' || location.pathname === '/projects/new'
              ? 'mobile-nav__item--active'
              : ''
          }`}
        >
          <span className="mobile-nav__icon">+</span>
          New
        </Link>
        <Link
          to="/settings"
          className={`mobile-nav__item ${
            location.pathname === '/settings' ? 'mobile-nav__item--active' : ''
          }`}
        >
          <span className="mobile-nav__icon">⚙</span>
          GPT
        </Link>
      </nav>
    </div>
  );
}
