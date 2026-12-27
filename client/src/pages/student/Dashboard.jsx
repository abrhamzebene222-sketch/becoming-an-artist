import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi, useAuth, fmtDate, cdn } from '../../api.js';
import { useI18n } from '../../i18n/index.jsx';
import { useProgress, weekDays, markSeen, sync } from '../../lib/progressStore.js';
import { DEFAULT_BADGES } from '../../lib/badges.js';
import Icon from '../../components/Icon.jsx';
import BadgeMedal from '../../components/BadgeMedal.jsx';
import RewardCelebration from '../../components/RewardCelebration.jsx';
import TokenBalanceCard from '../../components/TokenBalanceCard.jsx';
import GiftCard from '../../components/GiftCard.jsx';
import ArtButtons from '../../components/ArtButtons.jsx';
import { ProgressBar } from '../../components/Progress.jsx';
import { Sk, CourseTileSkeleton } from '../../components/Skeleton.jsx';

// Soft brand-teal "paint strokes": the picture fallback of a course tile when its lessons have no image yet (picked from the course id)
const TILE_ART = [
  ['#1FA69B', '#16302D'], ['#7FE3D9', '#1B4A45'], ['#168078', '#0F2321'], ['#BFF5F0', '#24524D'], ['#2D8F86', '#13302D'],
];
const pickArt = (id) => TILE_ART[[...String(id)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % TILE_ART.length];
const MAX_CONTINUE = 3;

// A short, calm home screen (mobile first): greeting · tokens · catalog · gift · streak · continue learning · badges · news · help.
// It NEVER waits: it draws at once from the copy saved on this device (or the default layout with placeholders on the very first
// launch) and fills in quietly when fresh data arrives (see lib/progressStore.js).
export default function Dashboard() {
  const { user } = useAuth();
  const { t, loc, lang } = useI18n();
  const navigate = useNavigate();
  const { view } = useProgress();
  const summary = useApi('/me/summary');
  const contact = useApi('/contact');
  const news = useApi('/news?limit=1');
  const gifts = useApi('/me/gifts');            // occasion gifts not opened yet (silent when offline / failing)
  const s = summary.data;
  const [q, setQ] = useState('');
  const [opened, setOpened] = useState(() => new Set());     // gifts opened on this screen
  const [balanceNow, setBalanceNow] = useState(null);        // balance right after a gift, before the server copies refresh

  const name = String(view?.name || user?.name || '').trim().split(' ')[0];
  const hour = new Date().getHours();
  const hello = t(`dash.hello.${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}`);
  // Badges: the real list once known (saved copy or server), otherwise the default grid with only the beginner badge open
  const rewards = view?.rewards || null;
  const badges = rewards?.badges || DEFAULT_BADGES;
  const topBadge = [...badges].reverse().find((b) => b.unlocked) || badges[0];
  const unlockedN = badges.filter((b) => b.unlocked).length;
  const celebrate = rewards?.pending?.[0] || null;      // a welcome gift / new badge the student has not seen yet

  // Token balance: User.creditEtb (from /me/summary), the saved dashboard copy while that loads, or the value a gift just returned
  const balance = balanceNow ?? (typeof s?.creditEtb === 'number' ? s.creditEtb : (typeof view?.tokens === 'number' ? view.tokens : null));
  const gift = (Array.isArray(gifts.data) ? gifts.data : []).find((g) => !opened.has(g.id)) || null;   // one at a time, oldest first
  const onGift = (id) => (r) => {
    setOpened((prev) => new Set(prev).add(id));
    if (r?.creditEtb != null) setBalanceNow(r.creditEtb);
    summary.reload(); sync();
  };

  // Continue learning: the course you were in first (it opens the next lesson), then the others — at most 3
  const hero = view?.hero || null;
  const rest = (view?.courses || []).filter((c) => c.id !== hero?.id);
  const tiles = [...(hero ? [{ c: hero, resume: true }] : []), ...rest.map((c) => ({ c, resume: false }))].slice(0, MAX_CONTINUE);
  const latest = Array.isArray(news.data) ? news.data[0] : null;
  const chips = [
    s?.pendingPayments > 0 && { to: '/enrolled#payments', icon: 'card', text: t('dashx.pendingChip', { n: s.pendingPayments }) },
    s?.nextSession && { to: '/sessions', icon: 'calendar', text: t('dashx.sessionChip', { when: fmtDate(s.nextSession.preferredAt) }) },
    s?.subscription && { to: '/enrolled', icon: 'check', text: t('dash.subscribedAll') },
    s?.upgrades?.length > 0 && { to: '/catalog', icon: 'plus', text: t('dashx.upgradeChip', { n: s.upgrades.reduce((n, u) => n + u.count, 0) }) },
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-5 max-w-3xl mx-auto w-full">
      {/* Greeting */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">{new Date().toLocaleDateString(lang === 'am' ? 'am-ET' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-2xl font-semibold mt-0.5 leading-tight break-words">
            {hello}{name && <>, <span className="font-script text-[2rem] text-mint-pale">{name}</span></>}
          </h1>
        </div>
        <a href="#badges" className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-ink-panel pl-1 pr-2.5 py-1 text-xs no-underline text-muted-soft hover:border-teal">
          <BadgeMedal badge={topBadge.badge} unlocked size={22} /><span className="max-w-[6.5rem] truncate">{t(`levels.${topBadge.badge}`)}</span>
        </a>
      </div>

      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-2 -mt-2" aria-label={t('dashx.updates')}>
          {chips.map((c) => (
            <li key={c.to + c.icon}>
              <Link to={c.to} className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-ink-panel px-3 py-1.5 text-xs text-muted-soft no-underline hover:border-teal">
                <Icon name={c.icon} size={13} className="text-teal-soft" />{c.text}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {/* Search (opens the catalog with the results) */}
      <form role="search" onSubmit={(e) => { e.preventDefault(); const v = q.trim(); navigate(v ? `/catalog?q=${encodeURIComponent(v)}` : '/catalog'); }} className="relative">
        <Icon name="search" size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-dim pointer-events-none" />
        <input type="search" className="input !rounded-full !py-2.5 pl-11 text-sm" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder={t('dash.searchPlaceholder')} aria-label={t('nav.search')} />
      </form>

      {/* Tokens + course catalog */}
      <div className="grid sm:grid-cols-[1fr_auto] gap-3">
        <TokenBalanceCard balance={balance} />
        <Link to="/catalog" className="btn-ghost justify-between sm:justify-center !rounded-2xl min-h-12 sm:min-h-[68px] px-4 no-underline">
          <span className="flex items-center gap-2.5"><Icon name="book" size={18} className="text-teal-soft" />{t('dashx.catalogButton')}</span>
          <Icon name="chevronRight" size={16} className="text-muted" />
        </Link>
      </div>

      <ArtButtons />

      {gift && <GiftCard key={gift.id} gift={gift} onClaimed={onGift(gift.id)} />}

      <StreakCard view={view} lang={lang} />

      {/* Continue learning: picture cards, sideways (snap, the next card peeks in) */}
      <section className="flex flex-col gap-2.5" aria-labelledby="dash-continue">
        <div className="flex items-center justify-between gap-3">
          <h2 id="dash-continue" className="text-lg font-semibold">{t('dash.continueLearning')}</h2>
          <Link to="/enrolled" className="text-sm">{t('dash.seeAll')}</Link>
        </div>
        <div className="scroll-row">
          {!view && [0, 1].map((i) => <CourseTileSkeleton key={i} />)}
          {tiles.map(({ c, resume }) => <CourseTile key={c.id} c={c} resume={resume} />)}
          {view && tiles.length === 0 && (
            <div className="card p-5 text-sm text-muted-soft w-[min(100%,420px)]">{t('dash.noCourses')} <Link to="/catalog">{t('dash.browseCatalog')}</Link></div>
          )}
        </div>
      </section>

      {/* Badges: every level has a badge; the ones not reached yet are faded and locked */}
      <section id="badges" className="flex flex-col gap-2.5 scroll-mt-20" aria-labelledby="dash-badges">
        <div className="flex items-end justify-between gap-3">
          <h2 id="dash-badges" className="text-lg font-semibold">{t('dash.achievements')}</h2>
          <span className="text-xs text-muted text-right">{t('dash.level', { n: unlockedN })} · {t(`levels.${topBadge.badge}`)}</span>
        </div>
        <div className="scroll-row !gap-2.5">
          {badges.map((b) => <BadgeCard key={b.key} b={b} />)}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="card px-3.5 py-3 flex flex-col gap-1 min-w-0">
            <p className="text-[11px] text-muted">{t('ach.studyTime')}</p>
            {rewards
              ? <p className="text-sm font-semibold leading-snug">{t('dashx.hours', { n: rewards.studyHours.total })}<span className="block text-[11px] font-normal text-muted-dim">{t('dashx.paidHours', { n: rewards.studyHours.paid })}</span></p>
              : <Sk className="h-4 w-24" />}
          </div>
          <Link to="/rewards" className="card px-3.5 py-3 flex flex-col gap-1.5 min-w-0 hover:border-teal no-underline">
            <span className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted truncate">{t('ach.shareGrowth')}</span>
              <span className="text-sm font-semibold text-teal-soft">{rewards ? `${rewards.sharePercent}%` : '0%'}</span>
            </span>
            <ProgressBar value={rewards?.sharePercent || 0} label={t('ach.shareGrowth')} height="h-1.5" />
            <span className="text-[11px] text-teal-soft">{t('ach.seeRewards')} ›</span>
          </Link>
        </div>
        <p className="text-[11px] text-muted-dim">{t('dash.badgesHint')}</p>
      </section>

      {celebrate && <RewardCelebration item={celebrate} badges={badges} onClose={() => markSeen([celebrate.key])} />}

      {/* Latest news: one compact item */}
      {latest && (
        <section className="flex flex-col gap-2.5" aria-labelledby="dash-news">
          <div className="flex items-center justify-between gap-3">
            <h2 id="dash-news" className="text-lg font-semibold">{t('news.latest')}</h2>
            <Link to="/news" className="text-sm">{t('news.all')}</Link>
          </div>
          <Link to={`/news/${latest.id}`} className="card p-2.5 flex items-center gap-3 hover:border-teal no-underline">
            {latest.imageUrl
              ? <img src={cdn(latest.imageUrl, 200)} alt="" loading="lazy" className="w-16 h-16 rounded-xl object-cover shrink-0" />
              : <span className="w-16 h-16 rounded-xl bg-teal-active grid place-items-center text-teal-soft shrink-0"><Icon name="megaphone" size={22} /></span>}
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] text-muted-dim">{fmtDate(latest.createdAt, false)}</span>
              <span className="block text-sm font-semibold leading-snug line-clamp-2 break-words text-strong">{loc(latest, 'title')}</span>
              {loc(latest, 'summary') && <span className="block text-xs text-muted-soft line-clamp-1">{loc(latest, 'summary')}</span>}
            </span>
            <Icon name="chevronRight" size={16} className="text-muted shrink-0" />
          </Link>
        </section>
      )}

      {/* Submit your work + Contact: small cards side by side, each opens in place */}
      <div className="grid grid-cols-2 gap-2.5 items-start">
        <details className="card group open:col-span-2">
          <summary className="list-none cursor-pointer p-3.5 flex items-center gap-2.5 min-h-12 [&::-webkit-details-marker]:hidden">
            <span className="w-8 h-8 rounded-full bg-teal-active grid place-items-center text-teal-soft shrink-0"><Icon name="send" size={15} /></span>
            <span className="text-sm font-semibold leading-tight flex-1 min-w-0 break-words">{t('dash.submitWork')}</span>
            <Icon name="chevronDown" size={15} className="text-muted shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-3.5 pb-3.5 flex flex-col gap-2">
            <span className="text-sm text-muted-soft">{t('dash.submitWorkText')}</span>
            <Link to="/assignment" className="text-sm">{t('nav.assignment')}</Link>
            {contact.data?.submissionLinks.map((l) => (
              <a key={l.id} href={l.url} target="_blank" rel="noreferrer" className="text-sm break-all">{l.label}</a>
            ))}
          </div>
        </details>
        <details className="card group open:col-span-2">
          <summary className="list-none cursor-pointer p-3.5 flex items-center gap-2.5 min-h-12 [&::-webkit-details-marker]:hidden">
            <span className="w-8 h-8 rounded-full bg-teal-active grid place-items-center text-teal-soft shrink-0"><Icon name="inbox" size={15} /></span>
            <span className="text-sm font-semibold leading-tight flex-1 min-w-0 break-words">{t('dash.contact')}</span>
            <Icon name="chevronDown" size={15} className="text-muted shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-3.5 pb-3.5 flex flex-col gap-2 text-sm">
            {contact.data?.contacts.map((c) => (
              <div key={c.id} className="flex justify-between gap-3">
                <span className="text-muted shrink-0">{t(`admin.settings.kinds.${c.kind}`)}</span><span className="text-right break-all">{c.value}</span>
              </div>
            ))}
            {contact.data && contact.data.contacts.length === 0 && <span className="text-muted">—</span>}
          </div>
        </details>
      </div>
    </div>
  );
}

/** Streak in one slim row: flame · "2-day streak" · this week as seven small circles. */
function StreakCard({ view, lang }) {
  const { t } = useI18n();
  const locale = lang === 'am' ? 'am-ET' : 'en-GB';
  const week = view?.streak.week || weekDays([]);   // before any data: this week with empty circles
  const n = view?.streak.current || 0;
  const today = week.find((d) => d.isToday);
  return (
    <section className="card px-3.5 py-3 flex items-center gap-3" aria-label={t('dash.streakTitle')}>
      <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${n > 0 ? 'bg-teal text-on-teal' : 'bg-ink-deep border border-line-strong text-muted-dim'}`}><Icon name="flame" size={19} /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-muted leading-tight">{t('dash.streakTitle')}{view && view.streak.best > 0 ? ` · ${t('dash.streakBest', { n: view.streak.best })}` : ''}</p>
        {view ? <p className="text-sm font-semibold truncate" title={today?.active ? t('dash.streakDone') : t('dash.streakHint')}>{n > 0 ? t('dash.streakDays', { n }) : t('dash.streakZero')}</p> : <Sk className="h-4 w-24 mt-1" />}
      </div>
      <ol className="flex items-center gap-1 shrink-0" aria-label={today?.active ? t('dash.streakDone') : t('dash.streakHint')}>
        {week.map((d) => (
          <li key={d.day} title={new Date(`${d.day}T12:00:00`).toLocaleDateString(locale, { weekday: 'long' })}
            className={`w-[18px] h-[18px] sm:w-5 sm:h-5 rounded-full grid place-items-center border-2 transition-colors duration-500 ${
              d.active ? 'bg-teal border-teal text-on-teal'
                : d.isToday ? 'border-teal-soft'
                  : 'border-line-strong'} ${d.isFuture ? 'opacity-50' : ''}`}>
            {d.active && <Icon name="check" size={10} />}
            <span className="sr-only">{new Date(`${d.day}T12:00:00`).toLocaleDateString(locale, { weekday: 'short' })}{d.active ? ' ✓' : ''}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * One course card: a real picture from the course (the first image in its lessons, in lesson order; for the "continue" card the
 * picture of the lesson you go on with), then the group, the title (2 lines max) and a thin progress bar.
 * No picture yet → the decorative teal wave. Fixed 16:11 picture box, so nothing jumps while the image loads.
 */
function CourseTile({ c, resume }) {
  const { t, loc } = useI18n();
  const [a, b] = pickArt(c.id);
  const src = (resume && c.next?.image) || c.coverImage?.url || '';
  const [state, setState] = useState('loading');   // loading | ready | failed
  const status = c.finished ? t('dash.finished') : c.began ? t('dash.percentComplete', { n: c.percent }) : t('dash.notStarted');
  const title = loc(c, 'title');
  const to = resume && c.next ? `/courses/${c.slug}/lessons/${c.next.id}` : `/courses/${c.slug}`;
  const showPic = !!src && state !== 'failed';
  return (
    <Link to={to} className="card w-[236px] sm:w-[252px] overflow-hidden flex flex-col hover:border-teal transition group ba-fade-in no-underline">
      <div className="relative aspect-[16/11] bg-ink-deep overflow-hidden">
        {showPic ? (
          <>
            {state === 'loading' && <span aria-hidden="true" className="skeleton absolute inset-0 !rounded-none" />}
            <img src={cdn(src, 480)} srcSet={`${cdn(src, 480)} 480w, ${cdn(src, 720)} 720w`} sizes="252px"
              alt={t('dashx.coverAlt', { title })} loading="lazy" decoding="async"
              onLoad={() => setState('ready')} onError={() => setState('failed')}
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 group-hover:scale-[1.03] [transition-property:opacity,transform] ${state === 'ready' ? 'opacity-100' : 'opacity-0'}`} />
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-ink-deep/85 via-ink-deep/25 to-transparent" />
          </>
        ) : (
          <span aria-hidden="true" className="absolute inset-0" style={{ background: `linear-gradient(120deg, ${a}, ${b})` }}>
            <svg viewBox="0 0 252 173" preserveAspectRatio="none" className="absolute inset-0 w-full h-full opacity-40">
              <path d="M0 120c40-40 70 26 120-8s90-32 132 6v55H0z" fill="rgba(255,255,255,.28)" />
              <path d="M0 145c50-20 80 12 130-6s80-14 122 4v30H0z" fill="rgba(0,0,0,.22)" />
            </svg>
          </span>
        )}
        {resume && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-ink-deep/85 backdrop-blur px-2 py-0.5 text-[10px] font-semibold text-mint">
            <Icon name="play" size={10} />{t('dash.resumeEyebrow')}
          </span>
        )}
        {c.finished && <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-ink-deep/85 grid place-items-center text-teal-soft"><Icon name="check" size={13} /></span>}
      </div>
      <div className="px-3 pt-2.5 pb-3 flex flex-col gap-1.5 flex-1 min-w-0">
        {c.category && <span className="text-[10px] uppercase tracking-widest text-teal-soft truncate">{loc(c.category, 'title')}</span>}
        <span className="text-sm font-semibold leading-snug line-clamp-2 break-words text-strong group-hover:text-mint min-h-[2.5rem]">{title}</span>
        {resume && c.next && <span className="text-[11px] text-muted-soft line-clamp-1 break-words">{t('dash.resumeNext')}: {loc(c.next, 'title')}</span>}
        <ProgressBar value={c.percent} label={status} height="h-1" className="mt-0.5" />
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className={`truncate ${c.began ? 'text-teal-soft font-semibold' : 'text-muted-dim'}`}>{status}</span>
          <span className="text-muted-dim shrink-0">{t('dashx.lessonsShort', { done: c.completedLessons, total: c.totalLessons })}</span>
        </div>
      </div>
    </Link>
  );
}

/** One badge, compact. Reached = full colour; not reached = faded with a padlock and a thin progress bar. */
function BadgeCard({ b }) {
  const { t } = useI18n();
  const need = b.kind === 'start' ? t('ach.reqStart')
    : b.kind === 'study' ? t(b.paidOnly ? 'ach.reqStudyPaid' : 'ach.reqStudy', { h: b.hours })
      : t('ach.reqShare', { p: b.percent });
  return (
    <div title={need} className={`card w-[104px] px-2 py-2.5 flex flex-col items-center gap-1.5 text-center transition-colors duration-500 ${b.unlocked ? 'border-teal/50 bg-gradient-to-b from-teal-active/60 to-ink-panel' : ''}`}>
      <BadgeMedal badge={b.badge} unlocked={b.unlocked} size={52} />
      <span className={`text-[11px] leading-tight font-semibold line-clamp-2 min-h-[2em] break-words ${b.unlocked ? 'text-strong' : 'text-muted'}`}>{t(`levels.${b.badge}`)}</span>
      {b.unlocked
        ? <span className="text-[10px] uppercase tracking-wider text-teal-soft">{t('dash.badgeUnlocked')}</span>
        : <ProgressBar value={b.progress || 0} label={need} height="h-1" className="w-full" />}
    </div>
  );
}
