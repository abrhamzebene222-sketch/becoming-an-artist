import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useApi } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import Logo from './Logo.jsx';
import Icon from './Icon.jsx';
import NotificationBell from './NotificationBell.jsx';
import LanguageToggle from './LanguageToggle.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import ArtButtons from './ArtButtons.jsx';
import UpdateNotice from './UpdateNotice.jsx';
import SyncStatus from './SyncStatus.jsx';
import { SearchPanel } from './SearchHits.jsx';
import useSearch from '../lib/useSearch.js';
import { registerBackHandler, goBack, isRootPath } from '../lib/backButton.js';

// `auth: true` items are only shown to logged-in users
const STUDENT_NAV = [
  { to: '/', key: 'dashboard', icon: 'grid', end: true, auth: true },
  { to: '/catalog', key: 'catalog', icon: 'book' },
  { to: '/news', key: 'news', icon: 'megaphone' },
  { to: '/enrolled', key: 'enrolled', icon: 'play', auth: true },
  { to: '/sessions', key: 'sessions', icon: 'calendar', auth: true },
  { to: '/self-evals', key: 'selfEval', icon: 'file', auth: true },
  { to: '/request', key: 'request', icon: 'plus', auth: true },
  { to: '/assignment', key: 'assignment', icon: 'send', auth: true },
  { to: '/rewards', key: 'rewards', icon: 'gift', auth: true },
  { to: '/teach', key: 'teach', icon: 'brush' },
];

const ADMIN_NAV = [
  { to: '/admin', key: 'dashboard', icon: 'grid', end: true },
  { to: '/admin/payments', key: 'payments', icon: 'card', badge: 'pendingPayments' },
  { to: '/admin/bookings', key: 'bookings', icon: 'calendar', badge: 'bookingRequests' },
  { to: '/admin/requests', key: 'requests', icon: 'inbox', badge: 'openCourseRequests' },
  { to: '/admin/teachers', key: 'teachers', icon: 'brush', badge: 'newTeacherApplications' },
  { to: '/admin/courses', key: 'courses', icon: 'folder' },
  { to: '/admin/self-evals', key: 'selfEvals', icon: 'file' },
  { to: '/admin/news', key: 'news', icon: 'megaphone' },
  { to: '/admin/gifts', key: 'gifts', icon: 'gift' },
  { to: '/admin/promos', key: 'promos', icon: 'megaphone' },
  { to: '/admin/telegram', key: 'telegram', icon: 'send', badge: 'pendingRewardTickets' },
  { to: '/admin/app-updates', key: 'appUpdates', icon: 'upload' },
  { to: '/admin/assignments', key: 'assignments', icon: 'image', badge: 'newAssignments' },
  { to: '/admin/cloudinary', key: 'cloudinary', icon: 'cloud' },
  { to: '/admin/settings', key: 'settings', icon: 'settings' },
  { to: '/admin/users', key: 'users', icon: 'users' },
];

export default function Layout({ portal }) {
  const { user, signOut, isAdmin } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const adminPortal = portal === 'admin';
  const onCatalog = location.pathname === '/catalog';
  const timer = useRef(null);
  // Live suggestions (courses + lessons) — not needed in the admin portal or on the catalog page (it shows results itself)
  const search = useSearch(adminPortal || onCatalog ? '' : q, { courses: 4, lessons: 6 });
  useEffect(() => () => clearTimeout(timer.current), []);

  // Mobile menu: closes on every page change, on Back (hardware or arrow), on Escape; the page behind can't scroll while it is open
  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const unregister = registerBackHandler(() => { setOpen(false); return true; });
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { unregister(); window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open]);
  const showBack = !isRootPath(location.pathname, user);
  const overview = useApi(adminPortal ? '/admin/overview' : null);
  const nav = (adminPortal ? ADMIN_NAV : STUDENT_NAV).filter((n) => !n.auth || user);

  const goSearch = (value) => navigate(`/catalog?q=${encodeURIComponent(value)}`, { replace: onCatalog });
  // On the catalog page the list filters while typing (after a short pause, not on every key)
  const onType = (value) => {
    setQ(value);
    if (onCatalog) { clearTimeout(timer.current); timer.current = setTimeout(() => goSearch(value), 250); }
  };

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[272px_1fr]">
      {!adminPortal && <SyncStatus />}
      {open && <div className="fixed inset-0 z-40 bg-black/70 lg:hidden" aria-hidden="true" onClick={() => setOpen(false)} />}
      <aside className={`${open ? 'flex fixed inset-y-0 left-0 z-50 w-[88%] max-w-sm overflow-y-auto shadow-2xl' : 'hidden'} lg:flex flex-col gap-6 bg-ink-deep border-r border-line px-5 py-7 pt-[calc(1.75rem+env(safe-area-inset-top,0px))] pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] lg:sticky lg:inset-y-auto lg:left-auto lg:top-0 lg:z-auto lg:w-auto lg:max-w-none lg:shadow-none lg:h-screen lg:overflow-y-auto`}>
        <div className="flex items-center justify-between lg:hidden">
          <Logo studio={adminPortal} />
          <button type="button" aria-label={t('nav.closeMenu')} onClick={() => setOpen(false)}
            className="w-11 h-11 rounded-xl border border-line-strong grid place-items-center text-2xl leading-none">×</button>
        </div>
        <Link to="/" className="hidden lg:block" onClick={() => setOpen(false)}><Logo studio={adminPortal} /></Link>
        {!adminPortal && (
          <div className="flex flex-col gap-2">
            <form onSubmit={(e) => { e.preventDefault(); clearTimeout(timer.current); goSearch(q); setOpen(false); }} role="search">
              <label className="label text-xs">{t('nav.search')}
                <input type="search" className="input text-sm" placeholder={t('nav.searchPlaceholder')} value={q}
                  onChange={(e) => onType(e.target.value)} />
              </label>
            </form>
            <SearchPanel q={q} search={search}
              onNavigate={() => { setQ(''); setOpen(false); }}
              onSeeAll={() => { goSearch(q); setOpen(false); }} />
          </div>
        )}
        <nav aria-label={adminPortal ? t('nav.adminNav') : t('nav.studentNav')} className="flex flex-col gap-1 text-[15px]">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <span className="flex items-center gap-3"><Icon name={n.icon} />{t(`nav.${n.key}`)}</span>
              {n.badge && overview.data?.[n.badge] > 0 && (
                <span className="bg-teal text-on-teal rounded-full px-2 text-xs font-bold">{overview.data[n.badge]}</span>
              )}
            </NavLink>
          ))}
          {adminPortal && (
            <NavLink to="/catalog" className="nav-link"><span className="flex items-center gap-3"><Icon name="book" />{t('nav.studentView')}</span></NavLink>
          )}
          {!adminPortal && isAdmin && (
            <NavLink to="/admin" className="nav-link"><span className="flex items-center gap-3"><Icon name="settings" />{t('app.studio')}</span></NavLink>
          )}
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          {!adminPortal && <ArtButtons stacked />}
          <ThemeToggle />
          {!adminPortal && (
            <div className="card p-4 flex flex-col gap-2.5">
              <span className="eyebrow">{t('nav.monthlyAccess')}</span>
              <span className="text-[15px] leading-snug">{t('nav.monthlyAccessText')}</span>
              <NavLink to="/subscribe" className="btn-primary text-sm" onClick={() => setOpen(false)}>{t('nav.viewSubscription')}</NavLink>
            </div>
          )}
          {user ? (
            <button type="button" onClick={() => { signOut(); navigate('/catalog'); }} className="nav-link">
              <span className="flex items-center gap-3"><Icon name="logout" />{t('nav.signOut')}</span>
            </button>
          ) : (
            <Link to="/login" state={{ from: location.pathname }} className="btn-ghost"><Icon name="login" />{t('nav.signIn')}</Link>
          )}
        </div>
      </aside>

      <div className="min-w-0">
        {/* Sticky compact header: stays on screen while scrolling (language, menu, notifications are always one tap away).
            Solid + blurred background so content never shows through; the top padding keeps it below the phone's status bar. */}
        <header className="sticky top-0 z-30 bg-ink/90 backdrop-blur-md supports-[backdrop-filter]:bg-ink/75 border-b border-line/60 pt-safe">
          <div className="flex items-center justify-between gap-2 px-3 sm:px-4 lg:px-10 h-14">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              {showBack && (
                <button type="button" aria-label={t('nav.back')} onClick={() => goBack(navigate, location.pathname, user)}
                  className="w-10 h-10 shrink-0 rounded-xl border border-line-strong grid place-items-center hover:border-teal"><Icon name="chevronLeft" size={18} /></button>
              )}
              <button type="button" aria-label={t('nav.menu')} aria-expanded={open} onClick={() => setOpen(!open)}
                className="lg:hidden w-10 h-10 shrink-0 rounded-xl border border-line-strong grid place-items-center hover:border-teal"><Icon name="menu" size={18} /></button>
              {/* Two-line mini wordmark: always readable next to the menu button, even on a 360px phone */}
              <Link to="/" lang="en" aria-label="Becoming an Artist" className="lg:hidden flex flex-col leading-none shrink-0 pl-0.5 no-underline">
                <span className="text-[13px] font-semibold text-teal tracking-tight">Becoming</span>
                <span className="font-script text-[19px] text-mint-pale -mt-0.5 ml-2.5 whitespace-nowrap">an Artist</span>
              </Link>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <LanguageToggle />
              {user ? (
                <>
                  <NotificationBell onNew={() => adminPortal && overview.reload()} />
                  <div className="w-9 h-9 rounded-full bg-teal-active grid place-items-center text-[13px] font-semibold text-mint shrink-0" title={user.name}>
                    {user.name?.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                </>
              ) : (
                <Link to="/login" state={{ from: location.pathname }} className="btn-primary py-2 px-3 text-sm hidden sm:inline-flex">{t('nav.signIn')}</Link>
              )}
            </div>
          </div>
        </header>
        <main className="px-4 lg:px-10 pt-4 pb-[calc(3rem+env(safe-area-inset-bottom,0px))]">
          {!adminPortal && <UpdateNotice />}
          <Outlet context={{ refreshOverview: overview.reload }} />
        </main>
      </div>
    </div>
  );
}
