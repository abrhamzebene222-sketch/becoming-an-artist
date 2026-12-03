import { useEffect, useMemo, useState } from 'react';
import { etb, useApi } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import Modal from './Modal.jsx';
import ContentPayOptions from './ContentPayOptions.jsx';
import Icon from './Icon.jsx';
import { Sk } from './Skeleton.jsx';

/**
 * "Add new lessons" to a group / course the student already bought.
 * The student sees the lessons added since the purchase (all ticked), may untick some, and the total follows the selection.
 * Then: pay with tokens, by receipt (only from the minimum receipt amount), or buy tokens first.
 *   target = { type: 'group' | 'course', id, courseId? (only this course's new lessons) }
 */
export default function UpgradePurchase({ target, credit = 0, onClose, onDone }) {
  const { t, loc } = useI18n();
  const q = useApi(`/me/upgrade?type=${target.type}&id=${target.id}${target.courseId ? `&course=${target.courseId}` : ''}`, [target.type, target.id, target.courseId]);
  const quote = q.data?.quote || null;
  const balance = q.data?.creditEtb ?? credit;
  const [sel, setSel] = useState(null);
  useEffect(() => { if (quote && !sel) setSel(new Set(quote.lessons.map((l) => l.id))); }, [quote]); // eslint-disable-line react-hooks/exhaustive-deps
  const picked = useMemo(() => (quote && sel ? quote.lessons.filter((l) => sel.has(l.id)) : []), [quote, sel]);
  const total = picked.reduce((s, l) => s + l.price, 0);
  const ids = picked.map((l) => l.id);
  const allOn = quote && sel && sel.size === quote.lessons.length;
  const toggle = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const showCourse = target.type === 'group' && !target.courseId;

  return (
    <Modal labelledBy="up-title" onClose={onClose} className="max-w-lg">
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="eyebrow">{t('upgrade.eyebrow')}</span>
            <h2 id="up-title" className="text-lg font-semibold mt-1 break-words">{quote ? loc(quote, 'title') : t('upgrade.title')}</h2>
            <p className="text-sm text-muted-soft mt-1">{t('upgrade.explain')}</p>
          </div>
          <button type="button" data-autofocus aria-label={t('guard.cancel')} onClick={onClose} className="w-10 h-10 -m-1.5 grid place-items-center rounded-xl text-muted hover:text-white shrink-0"><Icon name="x" /></button>
        </div>

        {q.loading && !quote && <div className="flex flex-col gap-2"><Sk className="h-12 w-full" /><Sk className="h-12 w-full" /></div>}
        {!q.loading && !quote && <p className="rounded-xl bg-teal-active p-4 text-mint text-sm" role="status">{q.error ? q.error.message : t('upgrade.nothing')}</p>}

        {quote && sel && (
          <>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="flex w-full items-center justify-between gap-3 text-sm text-muted mb-1.5">
                <span>{t('upgrade.newLessons', { n: quote.count })}</span>
                <button type="button" className="text-teal-soft text-sm min-h-9 px-1"
                  onClick={() => setSel(allOn ? new Set() : new Set(quote.lessons.map((l) => l.id)))}>{allOn ? t('upgrade.selectNone') : t('upgrade.selectAll')}</button>
              </legend>
              <ul className="flex flex-col gap-1.5 max-h-72 overflow-y-auto pr-1">
                {quote.lessons.map((l) => (
                  <li key={l.id}>
                    <label className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 cursor-pointer min-h-12 ${sel.has(l.id) ? 'border-teal/70 bg-teal-active/25' : 'border-line-strong'}`}>
                      <input type="checkbox" className="accent-teal w-5 h-5 shrink-0" checked={sel.has(l.id)} onChange={() => toggle(l.id)} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm leading-snug line-clamp-2 break-words">{loc(l, 'title')}</span>
                        {showCourse && <span className="block text-xs text-muted-dim truncate">{loc(l, 'courseTitle')}</span>}
                      </span>
                      <span className="text-xs text-muted-soft whitespace-nowrap shrink-0">{etb(l.price)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3" aria-live="polite">
              <span className="text-sm text-muted">{t('upgrade.selected', { n: picked.length })}</span>
              <strong className="text-lg text-teal-soft">{etb(total)}</strong>
            </div>
            {picked.length > 0 ? (
              <ContentPayOptions amount={total} purpose={`${target.type}_upgrade`} selectable
                categoryId={target.type === 'group' ? target.id : undefined}
                courseId={target.type === 'course' ? target.id : undefined}
                lessons={ids} credit={balance}
                redeem={{ type: `${target.type}_upgrade`, id: target.id, lessons: ids }}
                onDone={(kind) => { onDone?.(kind); }} />
            ) : <p className="text-sm text-muted">{t('upgrade.pickOne')}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}

/** The "Add new lessons — N lessons — X ETB" card on a course page (opens UpgradePurchase). */
export function UpgradeCard({ upgrade, onOpen, className = '' }) {
  const { t, loc } = useI18n();
  if (!upgrade?.count) return null;
  return (
    <button type="button" onClick={onOpen}
      className={`w-full text-left rounded-2xl border border-teal/60 bg-gradient-to-br from-teal-active/70 to-ink-panel p-4 flex items-center gap-3 hover:border-teal transition-colors ${className}`}>
      <span className="w-11 h-11 rounded-full bg-teal text-[#0B1312] grid place-items-center shrink-0"><Icon name="plus" size={20} /></span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold leading-snug">{t('upgrade.cardTitle')}</span>
        <span className="block text-sm text-mint">{t('upgrade.cardLine', { n: upgrade.count, price: etb(upgrade.totalEtb) })}</span>
        {upgrade.type === 'group' && <span className="block text-xs text-muted truncate">{t('upgrade.fromGroup', { name: loc(upgrade, 'title') })}</span>}
      </span>
      <Icon name="chevronRight" size={18} className="text-teal-soft shrink-0" />
    </button>
  );
}
