import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi, useAuth, fmtDate } from '../../api.js';
import { useI18n } from '../../i18n/index.jsx';
import { useProgress, weekDays, markSeen } from '../../lib/progressStore.js';
import { DEFAULT_BADGES } from '../../lib/badges.js';
import NewsCard from '../../components/NewsCard.jsx';
import Icon from '../../components/Icon.jsx';
import BadgeMedal from '../../components/BadgeMedal.jsx';
import RewardCelebration from '../../components/RewardCelebration.jsx';
import { ProgressBar, ProgressRing } from '../../components/Progress.jsx';
import { Sk, CourseTileSkeleton } from '../../components/Skeleton.jsx';

// Soft brand-teal "paint strokes" for the top of each course tile (picked from the course id, so a course keeps its look)
const TILE_ART = [
  ['#1FA69B', '#16302D'], ['#7FE3D9', '#1B4A45'], ['#168078', '#0F2321'], ['#BFF5F0', '#24524D'], ['#2D8F86', '#13302D'],
];
const pickArt = (id) => TILE_ART[[...String(id)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % TILE_ART.length];

// The dashboard NEVER waits: it draws at once from the copy saved on this device (or the default layout with placeholders on the very
// first launch) and fills in quietly when fresh data arrives (see lib/progressStore.js). The only loading signal is the thin line at the top.
export default function Dashboard() {
  const { user } = useAuth();
  const { t, loc, lang } = useI18n();
  const navigate = useNavigate();
  const { view } = useProgress();
  const summary = useApi('/me/summary');
  const catalog = useApi('/catalog');
  const contact = useApi('/contact');
  const news = useApi('/news?limit=3');
  const s = summary.data;
  const [q, setQ] = useState('');

  const name = String(view?.name || user?.name || '').trim().split(' ')[0];
  const hour = new Date().getHours();
  const hello = t(`dash.hello.${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}`);
  // Badges: the real list once known (saved copy or server), otherwise the default grid with only the beginner badge open
  const rewards = view?.rewards || null;
  const badges = rewards?.badges || DEFAULT_BADGES;
  const topBadge = [...badges].reverse().find((b) => b.unlocked) || badges[0];
  const unlockedN = badges.filter((b) => b.unlocked).length;
  const celebrate = rewards?.pending?.[0] || null;      // a welcome gift / new badge the student has not seen yet

  return (
    <div className="flex flex-col gap-7">
      {/* Greeting + tokens */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{new Date().toLocaleDateString(lang === 'am' ? 'am-ET' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-3xl font-semibold mt-1 leading-tight">
            {hello}{name && <>, <span className="font-script text-4xl text-mint-pale">{name}</span></>}
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          {view ? (
            <>
              <span className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-ink-panel px-3.5 py-2 text-sm">
                <BadgeMedal badge={topBadge.badge} unlocked size={22} />{t(`levels.${topBadge.badge}`)}
              </span>
              <Link to="/rewards" className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-ink-panel px-3.5 py-2 text-sm text-teal-soft hover:border-teal">
                <Icon name="coin" size={16} />{t('tokens.count', { n: view.tokens.toLocaleString('en-US') })}
              </Link>
            </>
          ) : <Sk className="h-9 w-44 rounded-full" />}
        </div>
      </div>

      {/* Search */}
      <form role="search" onSubmit={(e) => { e.preventDefault(); const v = q.trim(); navigate(v ? `/catalog?q=${encodeURIComponent(v)}` : '/catalog'); }} className="relative">
        <Icon name="search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-dim pointer-events-none" />
        <input type="search" className="input !rounded-full pl-11" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder={t('dash.searchPlaceholder')} aria-label={t('nav.search')} />
      </form>

      {/* Continue learning + streak */}
      <div className="grid lg:grid-cols-[1.45fr_1fr] gap-4">
        <ResumeCard view={view} />
        <StreakCard view={view} lang={lang} />
      </div>

      {/* Course cards, sideways */}
      <section className="flex flex-col gap-3" aria-label={t('dash.myCourses')}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">{t('dash.myCourses')}</h2>
          <Link to="/enrolled" className="text-sm">{t('dash.seeAll')}</Link>
        </div>
        <div className="scroll-row">
          {!view && [0, 1, 2].map((i) => <CourseTileSkeleton key={i} />)}
          {view?.courses.map((c) => <CourseTile key={c.id} c={c} />)}
          {view && view.courses.length === 0 && (
            <div className="card p-6 text-muted-soft w-[min(100%,420px)]">{t('dash.noCourses')} <Link to="/catalog">{t('dash.browseCatalog')}</Link></div>
          )}
        </div>
      </section>

      {/* Badges: every level has a badge; the ones not reached yet are faded and locked */}
      <section className="flex flex-col gap-3" aria-label={t('dash.achievements')}>
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-xl font-semibold">{t('dash.achievements')}</h2>
          <span className="text-sm text-muted">{t('dash.level', { n: unlockedN })} · {t(`levels.${topBadge.badge}`)}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {badges.map((b) => <BadgeCard key={b.key} b={b} />)}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="card p-4 flex flex-col gap-2">
            <p className="text-[13px] text-muted">{t('ach.studyTime')}</p>
            {rewards
              ? <p className="font-semibold">{t('ach.studyTimeValue', { total: rewards.studyHours.total, paid: rewards.studyHours.paid })}</p>
              : <Sk className="h-5 w-48" />}
          </div>
          <Link to="/rewards" className="card p-4 flex flex-col gap-2 hover:border-teal">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[13px] text-muted">{t('ach.shareGrowth')}</p>
              <span className="text-sm font-semibold text-teal-soft">{rewards ? `${rewards.sharePercent}%` : '0%'}</span>
            </div>
            <ProgressBar value={rewards?.sharePercent || 0} label={t('ach.shareGrowth')} />
            <p className="text-xs text-muted-dim">
              {rewards ? t('ach.shareValue', { earned: rewards.shareEarnedEtb.toLocaleString('en-US'), target: rewards.shareTargetEtb.toLocaleString('en-US') }) : t('ach.shareHint')}
              {' · '}<span className="text-teal-soft">{t('ach.seeRewards')}</span>
            </p>
          </Link>
        </div>
        <p className="text-xs text-muted-dim">{t('dash.badgesHint')}</p>
      </section>

      {celebrate && <RewardCelebration item={celebrate} badges={badges} onClose={() => markSeen([celebrate.key])} />}

      {/* Everything that was on the dashboard before stays below */}
      <section className="grid sm:grid-cols-3 gap-4" aria-label={t('nav.dashboard')}>
        <Stat label={t('dash.enrolledCourses')} value={s ? (s.subscription ? t('dash.subscribedAll') : s.enrolled.length) : '…'} />
        <Stat label={t('dash.pendingPayments')} value={s?.pendingPayments ?? '…'} />
        <Stat label={t('dash.nextSession')} value={s?.nextSession ? fmtDate(s.nextSession.preferredAt) : t('dash.noSession')} small />
      </section>

      {news.data?.length > 0 && (
        <section className="flex flex-col gap-4" aria-label={t('news.latest')}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">{t('news.latest')}</h2>
            <Link to="/news" className="text-sm">{t('news.all')}</Link>
          </div>
          <div className="grid gap-4">{news.data.map((n) => <NewsCard key={n.id} item={n} />)}</div>
        </section>
      )}

      <div className="grid xl:grid-cols-[1.6fr_1fr] gap-6">
        <section className="flex flex-col gap-4 min-w-0">
          <h2 className="text-xl font-semibold">{t('dash.curriculum')}</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {catalog.data?.map((cat, i) => (
              <Link key={cat.id} to={`/catalog#${cat.slug}`} className="card p-5 flex flex-col gap-2 hover:border-teal">
                <span className="eyebrow">{t('dash.group', { n: i + 1 })}</span>
                <span className="font-semibold">{loc(cat, 'title')}</span>
                <span className="text-sm text-muted leading-relaxed">{cat.courses.map((c) => loc(c, 'title')).join(' · ')}</span>
              </Link>
            ))}
            {!catalog.data && [0, 1].map((i) => <div key={i} className="card p-5 flex flex-col gap-2"><Sk className="h-3 w-16" /><Sk className="h-5 w-3/4" /><Sk className="h-3 w-full" /></div>)}
          </div>
        </section>

        <aside className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold">{t('dash.submitWork')}</h2>
          <div className="card p-5 flex flex-col gap-2.5">
            <span className="text-sm text-muted-soft">{t('dash.submitWorkText')}</span>
            {contact.data?.submissionLinks.map((l) => (
              <a key={l.id} href={l.url} target="_blank" rel="noreferrer" className="text-sm">{l.label}</a>
            ))}
          </div>
          <h2 className="text-xl font-semibold">{t('dash.contact')}</h2>
          <div className="card p-5 flex flex-col gap-2 text-sm">
            {contact.data?.contacts.map((c) => (
              <div key={c.id} className="flex justify-between gap-3">
                <span className="text-muted">{t(`admin.settings.kinds.${c.kind}`)}</span><span className="text-right break-all">{c.value}</span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** "Continue learning": the course you were in, where you stopped, one tap to go on. */
function ResumeCard({ view }) {
  const { t, loc } = useI18n();
  const shell = 'card relative overflow-hidden p-5 sm:p-6 flex items-center gap-5 bg-gradient-to-br from-teal-active via-ink-panel to-ink-panel';
  const glow = <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 w-44 h-44 rounded-full bg-teal/15 blur-2xl" />;

  if (!view) {
    return (
      <div className={shell}>{glow}
        <Sk className="h-[84px] w-[84px] rounded-full shrink-0" />
        <div className="flex-1 min-w-0 flex flex-col gap-2.5">
          <span className="eyebrow">{t('dash.resumeEyebrow')}</span>
          <Sk className="h-6 w-4/5" /><Sk className="h-3 w-3/5" /><Sk className="h-10 w-32 mt-1" />
        </div>
      </div>
    );
  }

  const c = view.hero;
  if (!c) {
    const allDone = view.courses.length > 0 && view.courses.every((x) => x.finished);
    return (
      <div className={shell}>{glow}
        <span className="w-[84px] h-[84px] rounded-full bg-ink-deep border border-line-strong grid place-items-center text-teal-soft shrink-0"><Icon name={allDone ? 'check' : 'brush'} size={34} /></span>
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <span className="eyebrow">{t('dash.resumeEyebrow')}</span>
          <p className="text-lg font-semibold leading-snug">{allDone ? t('dash.allDone') : t('dash.startFirst')}</p>
          {!allDone && <p className="text-sm text-muted-soft">{t('dash.startFirstText')}</p>}
          <Link to="/catalog" className="btn-primary self-start py-2.5 mt-1">{t('dash.browseCatalog')}</Link>
        </div>
      </div>
    );
  }

  const to = c.next ? `/courses/${c.slug}/lessons/${c.next.id}` : `/courses/${c.slug}`;
  return (
    <div className={`${shell} ba-fade-in`}>{glow}
      <ProgressRing value={c.percent} label={t('dash.percentComplete', { n: c.percent })} />
      <div className="flex-1 min-w-0 flex flex-col gap-1.5 relative">
        <span className="eyebrow">{t('dash.resumeEyebrow')}</span>
        <p className="text-xl font-semibold leading-snug line-clamp-2">{loc(c, 'title')}</p>
        {c.next && <p className="text-sm text-muted-soft line-clamp-1">{t('dash.resumeNext')}: {loc(c.next, 'title')}</p>}
        <p className="text-xs text-muted">{t('dash.lessonsDone', { done: c.completedLessons, total: c.totalLessons })}</p>
        <Link to={to} className="btn-primary self-start py-2.5 mt-2">{c.began ? t('dash.resumeButton') : t('dash.resumeStart')} <Icon name="chevronRight" size={16} /></Link>
      </div>
    </div>
  );
}

/** Streak: flame + this week as seven small circles joined by a line. */
function StreakCard({ view, lang }) {
  const { t } = useI18n();
  const locale = lang === 'am' ? 'am-ET' : 'en-GB';
  const week = view?.streak.week || weekDays([]);   // before any data: this week with empty circles
  const n = view?.streak.current || 0;
  const today = week.find((d) => d.isToday);
  return (
    <div className="card p-5 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className={`w-11 h-11 rounded-2xl grid place-items-center shrink-0 ${n > 0 ? 'bg-teal text-[#0B1312]' : 'bg-ink-deep border border-line-strong text-muted-dim'}`}><Icon name="flame" size={22} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-muted">{t('dash.streakTitle')}</p>
          {view ? <p className="font-semibold truncate">{n > 0 ? t('dash.streakDays', { n }) : t('dash.streakZero')}</p> : <Sk className="h-5 w-32 mt-1" />}
        </div>
        {view && view.streak.best > 0 && <span className="text-xs text-muted shrink-0">{t('dash.streakBest', { n: view.streak.best })}</span>}
      </div>
      <div className="relative">
        <span aria-hidden="true" className="absolute left-[7%] right-[7%] top-[27px] h-0.5 bg-line-strong" />
        <ol className="relative grid grid-cols-7 gap-1">
          {week.map((d) => (
            <li key={d.day} className="flex flex-col items-center gap-1.5">
              <span className={`text-[11px] ${d.isToday ? 'text-teal-soft font-semibold' : 'text-muted-dim'}`}>
                {new Date(`${d.day}T12:00:00`).toLocaleDateString(locale, { weekday: 'short' })}
              </span>
              <span className={`w-8 h-8 rounded-full grid place-items-center border-2 transition-colors duration-500 ${
                d.active ? 'bg-teal border-teal text-[#0B1312]'
                  : d.isToday ? 'bg-ink-panel border-teal-soft'
                    : 'bg-ink-panel border-line-strong'} ${d.isFuture ? 'opacity-50' : ''}`}>
                {d.active && <Icon name="check" size={15} />}
              </span>
            </li>
          ))}
        </ol>
      </div>
      {view && <p className="text-xs text-muted">{today?.active ? t('dash.streakDone') : t('dash.streakHint')}</p>}
    </div>
  );
}

function CourseTile({ c }) {
  const { t, loc } = useI18n();
  const [a, b] = pickArt(c.id);
  const status = c.finished ? t('dash.finished') : c.began ? t('dash.percentComplete', { n: c.percent }) : t('dash.notStarted');
  return (
    <Link to={`/courses/${c.slug}`} className="card w-[260px] overflow-hidden flex flex-col hover:border-teal transition group ba-fade-in">
      <div className="h-16 relative" style={{ background: `linear-gradient(120deg, ${a}, ${b})` }} aria-hidden="true">
        <svg viewBox="0 0 260 64" preserveAspectRatio="none" className="absolute inset-0 w-full h-full opacity-40">
          <path d="M0 44c40-26 70 18 120-6s90-22 140 4v22H0z" fill="rgba(255,255,255,.28)" />
          <path d="M0 54c50-14 80 8 130-4s80-10 130 2v12H0z" fill="rgba(0,0,0,.22)" />
        </svg>
        {c.finished && <span className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-ink-deep/80 grid place-items-center text-teal-soft"><Icon name="check" size={15} /></span>}
      </div>
      <div className="p-4 flex flex-col gap-2 flex-1">
        {c.category && <span className="eyebrow truncate">{loc(c.category, 'title')}</span>}
        <span className="font-semibold leading-snug line-clamp-2 group-hover:text-mint min-h-[2.75rem]">{loc(c, 'title')}</span>
        <ProgressBar value={c.percent} label={status} className="mt-1" />
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className={c.began ? 'text-teal-soft font-semibold' : 'text-muted-dim'}>{status}</span>
          <span className="text-muted-dim">{t('dash.lessonsDone', { done: c.completedLessons, total: c.totalLessons })}</span>
        </div>
      </div>
    </Link>
  );
}

/** One badge. Reached = full colour with a glow; not reached = faded, with a padlock and how far the student is. */
function BadgeCard({ b }) {
  const { t } = useI18n();
  const need = b.kind === 'start' ? t('ach.reqStart')
    : b.kind === 'study' ? t(b.paidOnly ? 'ach.reqStudyPaid' : 'ach.reqStudy', { h: b.hours })
      : t('ach.reqShare', { p: b.percent });
  return (
    <div className={`card p-3.5 flex flex-col items-center gap-2 text-center transition-colors duration-500 ${b.unlocked ? 'border-teal/50 bg-gradient-to-b from-teal-active/60 to-ink-panel' : ''}`}>
      <BadgeMedal badge={b.badge} unlocked={b.unlocked} size={76} />
      <span className={`text-[13px] leading-tight font-semibold ${b.unlocked ? 'text-white' : 'text-muted'}`}>{t(`levels.${b.badge}`)}</span>
      <span className="text-[11px] leading-snug text-muted-dim min-h-[2.2em]">{need}</span>
      {b.unlocked
        ? <span className="text-[11px] uppercase tracking-wider text-teal-soft">{t('dash.badgeUnlocked')}</span>
        : <ProgressBar value={b.progress || 0} label={need} height="h-1.5" className="w-full" />}
    </div>
  );
}

function Stat({ label, value, small }) {
  return (
    <div className="card p-5">
      <p className="text-[13px] text-muted">{label}</p>
      <p className={`mt-2 font-semibold ${small ? 'text-lg' : 'text-3xl'}`}>{value}</p>
    </div>
  );
}
