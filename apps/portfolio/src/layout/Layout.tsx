import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useTheme } from '../theme';
import { PortfolioPdfLink } from '@shared/components/PortfolioPdfLink';
import './layout.css';

const NAV = [
  ['/', 'nav.home'],
  ['/career', 'nav.career'],
  ['/projects', 'nav.projects'],
  ['/impact', 'nav.impact'],
  ['/ai-technology', 'nav.aiTech'],
  ['/about', 'nav.about'],
] as const;

export function Layout() {
  const { t, lang, setLang } = useI18n();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      menuRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <a
        className="skip-link btn"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        {t('common.skipToContent')}
      </a>
      <header className="site-header">
        <div className="container header-row">
          <NavLink to="/" className="brand">
            {t('nav.brand')}
          </NavLink>
          <button ref={menuRef} className="menu-btn btn btn-ghost" aria-expanded={open} aria-controls="primary-nav" onClick={() => setOpen((o) => !o)}>
            {t('nav.menu')}
          </button>
          <nav id="primary-nav" aria-label={t('nav.primary')} className={open ? 'nav open' : 'nav'}>
            {NAV.map(([to, key]) => (
              <NavLink key={to} to={to} end={to === '/'}>
                {t(key)}
              </NavLink>
            ))}
          </nav>
          <div className="header-tools">
            <PortfolioPdfLink compact />
            <button className="chip" onClick={() => setLang(lang === 'ko' ? 'en' : 'ko')} aria-label={t('nav.switchLangLabel')}>
              {t('nav.switchLang')}
            </button>
            <button className="chip" onClick={toggle} aria-label={t('nav.theme')} aria-pressed={theme === 'light'} data-testid="theme-toggle">
              ◐
            </button>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-row">
          <span>{t('common.disclaimer')}</span>
          <span>{t('common.copyright')}</span>
        </div>
      </footer>
    </>
  );
}
