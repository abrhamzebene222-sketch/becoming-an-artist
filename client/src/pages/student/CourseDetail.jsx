import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useApi, useAuth, etb } from '../../api.js';
import { useI18n } from '../../i18n/index.jsx';
import PaymentForm from '../../components/PaymentForm.jsx';
import ContentPayOptions from '../../components/ContentPayOptions.jsx';
import UpgradePurchase, { UpgradeCard } from '../../components/UpgradePurchase.jsx';
import Icon from '../../components/Icon.jsx';
import { FreeChip, PriceChip } from '../../components/PriceChip.jsx';
import { KidsBackdrop } from '../../components/KidsDecor.jsx';
import useKidsTheme, { isKidsCourse, isKidsSlug } from '../../lib/useKidsTheme.js';
import { ProgressBar } from '../../components/Progress.jsx';
import { CourseSkeleton } from '../../components/Skeleton.jsx';
import { useCourseProgress } from '../../lib/progressStore.js';

const mins = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

// Public page. Free courses open for everyone; admin-marked FREE PREVIEW lessons open for everyone;
// paid courses need login + purchase (course, sub-group, major group, monthly plan, or referral credit).
export default function CourseDetail() {
  const { slug } = useParams();
  const { t, loc, lang } = useI18n();
  const { user } = useAuth();
  const location = useLocation();
  const course = useApi(`/courses/${slug}`, [slug, user?.id]);
  const pricing = useApi('/pricing');
  const summary = useApi(user ? '/me/summary' : null, [user?.id]);
  const [plan, setPlan] = useState('course');
  const [upgrading, setUpgrading] = useState(false);
  const c = course.data;
  const prog = useCourseProgress(c?.id);   // this student's progress in the course (saved on the device, so it shows offline too)
  // Young Artists Club course → the whole page turns into the colourful kids theme (decided from the address first, so there is no flash)
  const kids = isKidsSlug(slug) || isKidsCourse(c);
  useKidsTheme(kids);
  const access = !!c?.hasAccess;
  const credit = summary.data?.creditEtb || 0;

  if (course.error) return <p className="text-muted">{t('course.notFound')}</p>;
  if (!c) return <CourseSkeleton />;

  // `locked` comes from the server: a purchase covers the lessons that existed when it was bought, lessons added later stay
  // locked until the student adds them ("Add new lessons") or unlocks them one by one with tokens. Older answers fall back.
  const canOpen = (l) => (typeof l.locked === 'boolean' ? !l.locked : (access || l.isPreview || l.unlocked));
  const lockedOwned = access && !free ? c.lessons.filter((l) => !canOpen(l)).length : 0;   // new lessons after the purchase
  // Free = the course itself is free OR it sits inside a free group. Free content never shows a price.
  const free = !!c.isFree || (c.breadcrumb || []).some((b) => b.isFree);
  const creditOn = !!pricing.data?.credit?.active;

  // Purchase options: this course, each group above it that has a price, monthly plans
  const offers = [
    ...(c.priceEtb ? [{ key: 'course', title: t('detail.planCourse'), note: t('course.lifetime'), price: c.priceEtb, purpose: 'course' }] : []),
    ...c.groupOffers.filter((g) => !g.owned).map((g) => ({
      key: `group:${g.id}`, title: t('detail.planGroup', { name: loc(g, 'title') }), note: t('course.lifetime'), price: g.priceEtb, purpose: 'group', group: g,
    })),
    ...(pricing.data?.monthlyPrice ? [{
      key: 'subscription', title: t('course.monthlyAll'), note: t('course.save', { p: pricing.data.savingsPercent }),
      price: pricing.data.monthlyPrice, purpose: 'subscription', monthly: true,
    }] : []),
  ];
  const selected = offers.find((o) => o.key === plan) || offers[0];
  // unlocking the whole course with tokens costs the price minus tokens already spent on its single lessons (the server decides)
  const tokenCost = selected?.purpose === 'course' ? (c.tokenRemaining ?? selected.price) : selected?.price;
  const refresh = () => { course.reload(); summary.reload(); };

  return (
    <div className="flex flex-col gap-6">
      {kids && <KidsBackdrop />}
      <nav aria-label="Breadcrumb" className="text-sm text-muted flex flex-wrap gap-x-1.5">
        <Link to="/catalog">{t('nav.catalog')}</Link>
        {c.breadcrumb.map((b) => <span key={b.id}>› {loc(b, 'title')}</span>)}
        <span>› {loc(c, 'title')}</span>
      </nav>
      <div className="grid xl:grid-cols-[1.55fr_1fr] gap-7 items-start">
        <section className="flex flex-col gap-6 min-w-0">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              {kids ? <span className="kids-sticker">{loc(c.category, 'title')}</span> : <span className="eyebrow">{loc(c.category, 'title')}</span>}
              {free && <FreeChip>{t('common.free')}</FreeChip>}
              {!free && !access && <span className="rounded-full border border-[#5A4A2A] bg-[#241E12] text-[#F2D98A] px-2.5 py-0.5 text-xs font-semibold">{t('detail.locked')}</span>}
              {!free && access && <span className="rounded-full bg-teal-active text-mint px-2.5 py-0.5 text-xs font-semibold">✓ {t('detail.unlocked')}</span>}
            </div>
            <h1 className={kids ? 'text-4xl sm:text-5xl font-bold mt-3 mb-2 leading-tight [text-shadow:0_3px_0_rgba(0,0,0,0.25)]' : 'text-3xl font-semibold mt-1.5 mb-2'}>{loc(c, 'title')}</h1>
            <p className="text-muted-soft leading-relaxed">{loc(c, 'summary')}</p>
          </div>

          {user && prog && prog.totalLessons > 0 && (
            <div className={`card p-4 flex flex-col gap-2 ${kids ? 'kids-card k-lime' : ''}`}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-muted">{t('progress.courseProgress')}</span>
                <span className="text-teal-soft font-semibold">{prog.finished ? t('dash.finished') : t('dash.percentComplete', { n: prog.percent })}</span>
              </div>
              <ProgressBar value={prog.percent} label={t('dash.percentComplete', { n: prog.percent })} height="h-2.5" />
              <span className="text-xs text-muted-dim">{t('dash.lessonsDone', { done: prog.completedLessons, total: prog.totalLessons })}</span>
            </div>
          )}

          {/* Lessons list — each lesson opens on its own page (video / PDF / text / images / YouTube) */}
          <div className={`card overflow-hidden ${kids ? 'kids-card k-sky' : ''}`}>
            <div className="p-5 pb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{t('course.lessonsTitle')}</h2>
              <span className="text-sm text-muted">{t('common.lessons', { n: c.lessons.length })}{creditOn && c.creditHours > 0 ? ` · ${t('credit.totalHours', { n: c.creditHours })}` : ''}</span>
            </div>
            {c.upgrade && user && (
              <div className="px-5 pb-3"><UpgradeCard upgrade={c.upgrade} onOpen={() => setUpgrading(true)} /></div>
            )}
            {lockedOwned > 0 && !c.upgrade && (
              <p className="mx-5 mb-3 rounded-xl border border-line-strong bg-ink p-3 text-sm text-muted-soft flex items-start gap-2" role="note">
                <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-[#F2D98A]" />{t('upgrade.lockedNote', { n: lockedOwned })}
              </p>
            )}
            {!access && !free && !c.hasPreview && c.lessons.length > 0 && (
              <p className="mx-5 mb-3 rounded-xl border border-[#5A4A2A] bg-[#241E12] p-3.5 text-sm text-[#F2D98A] flex items-start gap-2" role="note">
                <Icon name="lock" size={16} className="mt-0.5 shrink-0" />
                <span><span lang="am">{t('detail.noPreview')}</span>{lang === 'en' && <span className="block text-xs opacity-80">{t('detail.noPreviewEn')}</span>}</span>
              </p>
            )}
            {c.lessons.length === 0 && <p className="px-5 pb-5 text-sm text-muted">{t('course.noLessons')}</p>}
            <ul className={kids ? 'kids-rainbow' : undefined}>
              {c.lessons.map((l, i) => {
                const open = canOpen(l);
                const done = !!prog?.doneIds.includes(l.id);
                const buyable = !open && !!user && l.tokenPrice > 0;     // locked, but can be unlocked alone with tokens → opens its own page
                const icon = l.kind === 'pdf' ? 'file' : l.kind === 'video' ? 'play' : l.blockTypes?.includes('youtube') ? 'youtube' : 'text';
                const inner = (
                  <>
                    {kids ? (
                      <span className={`shrink-0 w-9 h-9 rounded-full grid place-items-center font-kids font-bold text-[#2A1458] shadow-[0_3px_0_rgba(0,0,0,0.25)] ${open ? 'bg-[rgb(var(--k))]' : 'bg-muted-dim/60'}`}>{done ? <Icon name="check" size={18} /> : i + 1}</span>
                    ) : done ? (
                      <Icon name="check" size={16} className="text-teal shrink-0" />
                    ) : (
                      <Icon name={open ? icon : 'lock'} size={16} className={open ? 'text-teal-soft shrink-0' : 'text-[#F2D98A] shrink-0'} />
                    )}
                    {/* Title first. On phones the Free-preview / price chip sits on its own row below the title; on wider screens it sits to the right. */}
                    <span className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                      <span className={`min-w-0 sm:flex-1 line-clamp-2 break-words ${kids ? 'font-semibold text-[15px]' : ''}`}>{kids ? '' : `${i + 1} · `}{loc(l, 'title')}</span>
                      {((!access && l.isPreview) || !open) && (
                        <span className="flex items-center gap-2 shrink-0">
                          {!access && l.isPreview && <FreeChip>{t('detail.previewTag')}</FreeChip>}
                          {!open && access && !free && <span className="text-[11px] font-semibold uppercase tracking-wide text-[#F2D98A] whitespace-nowrap">{t('upgrade.newTag')}</span>}
                          {!open && (buyable
                            ? <PriceChip className="!text-[#F2D98A] !border-[#5A4A2A]">{t('tokens.count', { n: l.tokenPrice.toLocaleString('en-US') })}</PriceChip>
                            : <span className="text-xs text-[#F2D98A] whitespace-nowrap">{t('detail.locked')}</span>)}
                        </span>
                      )}
                    </span>
                    {kids && <Icon name={icon} size={15} className={open ? 'text-[rgb(var(--k))] shrink-0' : 'text-muted-dim shrink-0'} />}
                    {l.durationSec ? <span className="text-xs text-muted-dim hidden sm:inline">{mins(l.durationSec)}</span> : null}
                    {creditOn && l.creditHours > 0 && <span className="text-xs text-muted-dim shrink-0 hidden sm:inline">{t('credit.hoursShort', { n: l.creditHours })}</span>}
                    {open && <span aria-hidden="true" className="shrink-0 text-muted text-xl leading-none">›</span>}
                  </>
                );
                return (
                  <li key={l.id} className={`border-t ${kids ? 'border-line/70' : 'border-line'}`}>
                    {open || buyable ? (
                      <Link to={`/courses/${slug}/lessons/${l.id}`}
                        className="w-full flex items-center gap-3 px-5 py-3.5 text-left text-sm min-h-12 hover:bg-ink/60">{inner}</Link>
                    ) : (
                      <div aria-disabled="true" className="w-full flex items-center gap-3 px-5 py-3.5 text-left text-sm min-h-12 cursor-not-allowed">{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
            {!access && !user && !free && (
              <div className="p-5 border-t border-line flex flex-wrap items-center gap-3 text-sm text-muted">
                <Icon name="lock" />{t('course.signInToWatch')}
                <Link to="/login" state={{ from: location.pathname }} className="btn-primary py-2.5">{t('nav.signIn')}</Link>
              </div>
            )}
          </div>

          <div className={`card p-6 flex flex-col gap-4 ${kids ? 'kids-card k-pink' : ''}`}>
            <h2 className="text-lg font-semibold">{t('course.outcomesTitle')}</h2>
            {c.learningOutcomes && <p className="text-sm text-muted-soft leading-relaxed"><strong className="text-white">{t('course.afterCourse')} </strong>{c.learningOutcomes}</p>}
            {c.deliverables && <p className="text-sm text-muted-soft leading-relaxed"><strong className="text-white">{t('course.deliverable')} </strong>{c.deliverables}</p>}
            <div className="flex flex-col gap-2.5 text-sm">
              {c.evaluationCriteria.map((k) => (
                <div key={k.criterion} className="flex justify-between gap-3 px-4 py-3 bg-ink rounded-xl">
                  <span>{k.criterion}</span><span className="text-teal-soft font-semibold">{k.weight}%</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              {access && user && (
                <Link to={`/assignment?course=${c.id}`} className="btn-primary self-start"><Icon name="send" size={16} />Submit assignment to instructor</Link>
              )}
              {access && c.submissionLink && (
                <a href={c.submissionLink.url} target="_blank" rel="noreferrer" className="btn-ghost self-start">Get help</a>
              )}
            </div>
          </div>
        </section>

        <aside className={`card p-6 flex flex-col gap-5 xl:sticky xl:top-6 ${kids ? 'kids-card k-sun' : ''}`}>
          {free ? (
            <>
              <h2 className="text-lg font-semibold">{t('course.freeTitle')}</h2>
              <p className="text-sm text-muted-soft">{t('course.freeText')}</p>
            </>
          ) : access ? (
            <>
              <p className="text-mint flex items-center gap-2"><Icon name="check" />{t('course.youHaveAccess')}</p>
              {c.upgrade && user && <UpgradeCard upgrade={c.upgrade} onOpen={() => setUpgrading(true)} />}
            </>
          ) : !user ? (
            <>
              <h2 className="text-lg font-semibold">{t('course.unlockTitle')}</h2>
              <p className="text-lg font-semibold text-teal-soft">{offers[0] ? etb(offers[0].price) : t('common.priceSoon')}</p>
              <p className="text-sm text-muted-soft">{t('course.signInToBuy')}</p>
              <Link to="/login" state={{ from: location.pathname }} className="btn-primary">{t('nav.signIn')}</Link>
              <Link to="/login?mode=register" state={{ from: location.pathname }} className="btn-ghost">{t('nav.signUp')}</Link>
            </>
          ) : (
            <>
              <h2 className="text-lg font-semibold">{t('course.unlockTitle')}</h2>
              {offers.length === 0 && <p className="text-sm text-muted">{t('pay.priceSoon')}</p>}
              {offers.length > 0 && (
                <fieldset className="flex flex-col gap-2.5">
                  <legend className="text-sm text-muted mb-2">{t('course.choosePlan')}</legend>
                  {offers.map((o) => (
                    <PlanOption key={o.key} checked={selected?.key === o.key} onChange={() => setPlan(o.key)}
                      title={o.title} note={o.note} price={`${etb(o.price)}${o.monthly ? t('common.perMonth') : ''}`} />
                  ))}
                  <Link to="/subscribe" className="text-sm text-teal-soft self-start">{t('detail.planMonthly')} →</Link>
                </fieldset>
              )}
              {/* Course / group: tokens · receipt (from the minimum) · buy tokens.  Monthly plan: receipt only, as before. */}
              {selected && !selected.monthly && (
                <ContentPayOptions key={selected.key} purpose={selected.purpose} amount={selected.price} tokenAmount={tokenCost}
                  courseId={selected.purpose === 'course' ? c.id : undefined}
                  categoryId={selected.purpose === 'group' ? selected.group.id : undefined}
                  credit={credit}
                  redeem={selected.purpose === 'group' ? { type: 'group', id: selected.group.id } : { type: 'course', id: c.id }}
                  onDone={refresh} />
              )}
              {selected?.monthly && (
                <PaymentForm key={selected.key} purpose={selected.purpose} amount={selected.price} onDone={course.reload} />
              )}
            </>
          )}
        </aside>
      </div>
      {upgrading && c.upgrade && (
        <UpgradePurchase target={{ type: c.upgrade.type, id: c.upgrade.id, courseId: c.upgrade.courseId || undefined }} credit={credit}
          onClose={() => setUpgrading(false)} onDone={refresh} />
      )}
    </div>
  );
}

function PlanOption({ checked, onChange, title, note, price }) {
  return (
    <label className={`flex items-center gap-3 p-3.5 rounded-xl cursor-pointer border ${checked ? 'border-2 border-teal bg-teal-active/50' : 'border-line-strong'}`}>
      <input type="radio" name="plan" checked={checked} onChange={onChange} className="accent-teal" />
      <span className="flex-1 min-w-0 break-words"><strong>{title}</strong><br /><span className="text-[13px] text-teal-soft">{note}</span></span>
      <span className="text-sm font-medium text-muted-soft text-right whitespace-nowrap shrink-0">{price}</span>
    </label>
  );
}