import { Link } from 'react-router-dom';
import { etb } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';
import { FreeChip, PriceChip } from './PriceChip.jsx';
import { ProgressBar } from './Progress.jsx';

// `free` = the course sits inside a free group (the course itself may not be flagged free) → still no price.
// `progress` = the student's progress in this course (from lib/progressStore.js) → a bar and "85% complete"
export default function CourseCard({ course, category, owned, kids = false, free = false, progress = null }) {
  const { t, loc } = useI18n();
  let price;
  if (course.isFree || free) price = <FreeChip>{t('common.free')}</FreeChip>;                 // free → a small "Free" label, never a price
  else if (owned) price = <span className="text-teal-soft text-xs font-semibold whitespace-nowrap">{t('common.enrolled')}</span>;
  else price = course.priceEtb ? <PriceChip>{etb(course.priceEtb)}</PriceChip> : <span className="text-xs text-muted-dim">{t('common.priceSoon')}</span>;

  // Young Artists Club: sticker-style card; the colour comes from the parent's .kids-rainbow (--k)
  if (kids) {
    return (
      <Link to={`/courses/${course.slug}`} className="kids-card p-5 flex flex-col gap-3 group">
        <span className="w-12 h-12 rounded-2xl grid place-items-center bg-[rgb(var(--k))] text-[#2A1458] -rotate-6 transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110 shadow-[0_3px_0_rgba(0,0,0,0.25)]">
          <Icon name="brush" size={24} />
        </span>
        <span className="text-lg font-bold font-kids leading-snug group-hover:text-mint">{loc(course, 'title')}</span>
        <span className="text-sm text-muted-soft leading-relaxed line-clamp-3">{loc(course, 'summary')}</span>
        <span className="mt-auto pt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 text-sm">
          <span className="rounded-full bg-strong/10 px-3 py-1 text-muted-soft">{t('common.lessons', { n: course.lessonCount ?? 0 })}</span>
          {price}
        </span>
      </Link>
    );
  }

  return (
    <Link to={`/courses/${course.slug}`} className="card p-5 flex flex-col gap-3 hover:border-teal transition group">
      {category && <span className="eyebrow">{category}</span>}
      <span className="text-lg font-semibold group-hover:text-mint">{loc(course, 'title')}</span>
      <span className="text-sm text-muted-soft leading-relaxed line-clamp-3">{loc(course, 'summary')}</span>
      {progress && progress.totalLessons > 0 && (
        <span className="flex flex-col gap-1.5 pt-1">
          <ProgressBar value={progress.percent} label={t('dash.percentComplete', { n: progress.percent })} />
          <span className="flex justify-between gap-2 text-xs">
            <span className={progress.began ? 'text-teal-soft font-semibold' : 'text-muted-dim'}>{progress.finished ? t('dash.finished') : progress.began ? t('dash.percentComplete', { n: progress.percent }) : t('dash.notStarted')}</span>
            <span className="text-muted-dim">{t('dash.lessonsDone', { done: progress.completedLessons, total: progress.totalLessons })}</span>
          </span>
        </span>
      )}
      <span className="mt-auto pt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 text-sm">
        <span className="text-muted-dim">{t('common.lessons', { n: course.lessonCount ?? 0 })}</span>
        {price}
      </span>
    </Link>
  );
}
