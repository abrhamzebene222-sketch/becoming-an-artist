import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useApi, useAuth } from '../../api.js';
import { useI18n } from '../../i18n/index.jsx';
import LessonContent from '../../components/LessonContent.jsx';
import TokenUnlock from '../../components/TokenUnlock.jsx';
import SelfEvalBuy from '../../components/SelfEvalBuy.jsx';
import Icon from '../../components/Icon.jsx';
import { FreeChip } from '../../components/PriceChip.jsx';
import { KidsBackdrop } from '../../components/KidsDecor.jsx';
import useKidsTheme, { isKidsCourse, isKidsSlug } from '../../lib/useKidsTheme.js';
import { LessonPageSkeleton } from '../../components/Skeleton.jsx';
import { recordLesson, useCourseProgress, useStudyTimer } from '../../lib/progressStore.js';

// One lesson on its own page: /courses/:slug/lessons/:lessonId
// Same access rules as the course page: free courses and FREE PREVIEW lessons are open to everyone,
// paid lessons need login + purchase. The lesson list comes from the course (also cached for offline use).
export default function LessonPage() {
  const { slug, lessonId } = useParams();
  const { t, loc } = useI18n();
  const { user } = useAuth();
  const location = useLocation();
  const course = useApi(`/courses/${slug}`, [slug, user?.id]);
  const pricing = useApi('/pricing');
  const c = course.data;
  // Young Artists Club lesson → the whole screen (background, menu, buttons) turns kids-colourful
  const kids = isKidsSlug(slug) || isKidsCourse(c);
  useKidsTheme(kids);

  // Every new lesson starts at the top of the page
  useEffect(() => { window.scrollTo(0, 0); }, [lessonId]);

  // Progress: opening a lesson = "started" (saved on the device at once, sent to the server when possible, also offline)
  const prog = useCourseProgress(c?.id);
  const row = c?.lessons?.find((l) => l.id === lessonId);
  // `locked` from the server = lesson-level rule (a lesson added after the purchase stays locked); older answers fall back
  const opens = (l) => (typeof l.locked === 'boolean' ? !l.locked : (!!c?.hasAccess || l.isPreview || l.unlocked));
  const canRead = !!user && !!row && opens(row);
  useEffect(() => { if (canRead) recordLesson(c.id, lessonId, 'start'); }, [canRead, c?.id, lessonId]); // eslint-disable-line react-hooks/exhaustive-deps
  useStudyTimer(c?.id, lessonId, canRead);                // study time: counted only while the student is really active in the lesson
  const [marked, setMarked] = useState(null);                 // the lesson just completed on this screen
  const done = marked === lessonId || !!prog?.doneIds.includes(lessonId);

  if (course.error) return <p className="text-muted">{t('course.notFound')}</p>;
  if (!c) return <LessonPageSkeleton />;

  const lessons = c.lessons || [];
  const index = lessons.findIndex((l) => l.id === lessonId);
  const backToCourse = `/courses/${slug}`;

  if (index < 0) {
    return (
      <div className="flex flex-col gap-4 items-start">
        <p className="text-muted">{t('lessonPage.notFound')}</p>
        <Link to={backToCourse} className="btn-ghost py-2.5 text-sm">← {t('lessonPage.backToCourse')}</Link>
      </div>
    );
  }

  const lesson = lessons[index];
  const access = !!c.hasAccess;
  const open = opens(lesson);
  const newForOwner = !open && access && !!user;                     // added after the student's purchase
  const free = !!c.isFree || (c.breadcrumb || []).some((b) => b.isFree);   // free course / inside a free group → no price anywhere
  const prev = index > 0 ? lessons[index - 1] : null;
  const next = index < lessons.length - 1 ? lessons[index + 1] : null;
  const lessonLink = (l) => `/courses/${slug}/lessons/${l.id}`;

  return (
    <div className="flex flex-col gap-5 max-w-3xl w-full mx-auto">
      {kids && <KidsBackdrop />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to={backToCourse} className="btn-ghost py-2.5 text-sm">← {t('lessonPage.backToCourse')}</Link>
        <span className={kids ? 'kids-sticker' : 'text-sm text-muted'}>{t('lessonPage.position', { n: index + 1, total: lessons.length })}</span>
      </div>

      {kids && (
        <div role="progressbar" aria-valuemin={1} aria-valuemax={lessons.length} aria-valuenow={index + 1}
          className="h-3.5 rounded-full bg-ink-deep border-2 border-line overflow-hidden">
          <div className="h-full rounded-full transition-[width] duration-700 ease-out"
            style={{ width: `${((index + 1) / lessons.length) * 100}%`, background: 'linear-gradient(90deg,#FF7A59,#FFD166,#9BE564,#4CC9F0,#FF8FB8)' }} />
        </div>
      )}

      <header>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="eyebrow">{loc(c, 'title')}</span>
          {free
            ? <FreeChip>{t('common.free')}</FreeChip>
            : (lesson.isPreview && !access && <FreeChip>{t('detail.previewTag')}</FreeChip>)}
        </div>
        <h1 className={kids ? 'text-3xl sm:text-4xl font-bold mt-1.5 leading-tight [text-shadow:0_3px_0_rgba(0,0,0,0.25)]' : 'text-2xl sm:text-3xl font-semibold mt-1.5 leading-snug'}>{lesson.title}</h1>
        {pricing.data?.credit?.active && lesson.creditHours > 0 && <p className="text-xs text-muted-dim mt-1">{t('credit.hoursShort', { n: lesson.creditHours })}</p>}
        {loc(lesson, 'subtitle') && <p className="text-muted-soft mt-2 leading-relaxed">{loc(lesson, 'subtitle')}</p>}
      </header>

      <div className={`card overflow-hidden ${kids ? 'kids-card k-sky' : ''}`}>
        {open ? (
          <LessonContent key={lesson.id} lessonId={lesson.id} />
        ) : (
          <div className="p-6 flex flex-col gap-4 items-start">
            <p className="flex items-start gap-2 text-[#F2D98A]"><Icon name="lock" size={18} className="mt-0.5 shrink-0" />{newForOwner ? t('upgrade.lessonAdded') : user ? t('course.locked') : t('course.signInToWatch')}</p>
            {user && lesson.tokenPrice > 0 && (
              <TokenUnlock type="lesson" id={lesson.id} price={lesson.tokenPrice} onDone={course.reload} className="w-full" />
            )}
            {user
              ? <Link to={backToCourse} className={lesson.tokenPrice > 0 ? 'btn-ghost' : 'btn-primary'}>{newForOwner ? t('upgrade.cardTitle') : t('lessonPage.unlockCourse')}</Link>
              : <Link to="/login" state={{ from: location.pathname }} className="btn-primary">{t('nav.signIn')}</Link>}
          </div>
        )}
      </div>

      {user && <SelfEvalBuy key={lesson.id} lessonId={lesson.id} />}

      {user && open && (
        <button type="button" disabled={done} aria-pressed={done}
          onClick={() => { recordLesson(c.id, lesson.id, 'complete'); setMarked(lesson.id); }}
          className={`${done ? 'btn-ghost' : 'btn-primary'} justify-center`}>
          <Icon name="check" size={16} />{done ? t('progress.completed') : t('progress.markComplete')}
        </button>
      )}

      <nav aria-label={t('course.lessonsTitle')} className="grid grid-cols-2 gap-3">
        {prev
          ? <Link to={lessonLink(prev)} className="btn-ghost justify-center text-sm">← {t('lessonPage.previous')}</Link>
          : <span />}
        {next
          ? <Link to={lessonLink(next)} className="btn-primary justify-center text-sm">{t('lessonPage.next')} →</Link>
          : <Link to={backToCourse} className="btn-primary justify-center text-sm">{t('lessonPage.finish')}</Link>}
      </nav>
    </div>
  );
}
