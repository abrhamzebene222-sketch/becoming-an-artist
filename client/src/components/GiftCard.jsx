import { useState } from 'react';
import { api, cdn } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import Modal from './Modal.jsx';
import Icon from './Icon.jsx';

/**
 * Occasion gift (Admin › Gifts) at the top of the Dashboard: the occasion picture wrapped with a ribbon and bow.
 * Tapping it opens the gift: the tokens are claimed (once per account — the server guarantees it) and a short celebration shows.
 *   gift: { id, title, titleAm, description, descriptionAm, image, amountEtb }
 *   onClaimed({ creditEtb, amountEtb }) → the parent updates the balance and moves on to the next gift (oldest first)
 */
export default function GiftCard({ gift, onClaimed }) {
  const { t, loc } = useI18n();
  const [state, setState] = useState('closed');   // closed | opening | opened | failed
  const [result, setResult] = useState(null);

  const open = async () => {
    setState('opening');
    try {
      const r = await api(`/me/gifts/${gift.id}/claim`, { method: 'POST' });
      setResult(r); setState('opened');
    } catch (e) {
      if (e.status === 409 || e.status === 404) { onClaimed?.(null); setState('closed'); return; }  // already opened / ended: just hide it
      setState('failed');
    }
  };
  const close = () => {
    if (state === 'opened') onClaimed?.(result);
    setState('closed');
  };
  const title = loc(gift, 'title');

  return (
    <>
      <button type="button" onClick={open} aria-haspopup="dialog"
        className="gift-card group relative w-full overflow-hidden rounded-2xl border border-teal/50 bg-ink-panel text-left shadow-[0_10px_30px_-14px_rgb(var(--c-teal)/0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal">
        <span className="relative block aspect-[16/7] bg-gradient-to-br from-teal-active to-ink-deep">
          {gift.image?.url && <img src={cdn(gift.image.url, 720)} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />}
          <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-ink-deep/95 via-ink-deep/30 to-transparent" />
          {/* ribbon + bow */}
          <span aria-hidden="true" className="absolute inset-y-0 right-[18%] w-3.5 bg-gradient-to-b from-[#F2D98A] via-[#E7B95B] to-[#C9973A] shadow-[0_0_8px_rgba(0,0,0,.35)]" />
          <span aria-hidden="true" className="absolute inset-x-0 top-[38%] h-3.5 bg-gradient-to-r from-[#F2D98A] via-[#E7B95B] to-[#C9973A] shadow-[0_0_8px_rgba(0,0,0,.35)]" />
          <svg aria-hidden="true" viewBox="0 0 64 40" className="gift-bow absolute right-[18%] top-[38%] w-16 h-10 translate-x-[calc(50%-7px)] -translate-y-[calc(50%-7px)] drop-shadow">
            <path d="M32 20C22 4 6 4 6 14s16 10 26 6z" fill="#E7B95B" stroke="#9C7128" strokeWidth="1.5" />
            <path d="M32 20c10-16 26-16 26-6s-16 10-26 6z" fill="#E7B95B" stroke="#9C7128" strokeWidth="1.5" />
            <path d="M30 20l-8 18 6-3 3 5 1-20zM34 20l8 18-6-3-3 5-1-20z" fill="#D8A548" stroke="#9C7128" strokeWidth="1.2" />
            <circle cx="32" cy="20" r="5" fill="#F2D98A" stroke="#9C7128" strokeWidth="1.5" />
          </svg>
          <span className="absolute left-3.5 right-[30%] bottom-3 flex flex-col gap-1">
            <span className="inline-flex self-start items-center gap-1 rounded-full bg-[#F2D98A] text-[#3A2A0A] text-[11px] font-bold px-2 py-0.5"><Icon name="gift" size={12} />{t('gift.badge')}</span>
            <span className="text-lg font-semibold leading-snug text-white line-clamp-2 break-words">{title}</span>
          </span>
        </span>
        <span className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="text-sm font-semibold text-mint">{t('gift.tap')}</span>
          <span className="gift-nudge w-8 h-8 rounded-full bg-teal text-[#0B1312] grid place-items-center shrink-0"><Icon name="chevronRight" size={16} /></span>
        </span>
      </button>

      {state !== 'closed' && (
        <Modal labelledBy="gift-title" onClose={close} className="max-w-sm text-center relative overflow-hidden" panelClassName="card p-6">
          {state === 'opened' && (
            <span aria-hidden="true" className="gift-confetti pointer-events-none absolute inset-0">
              {Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--i': i }} />)}
            </span>
          )}
          <div className="relative flex flex-col items-center gap-3">
            <span className={`w-20 h-20 rounded-full grid place-items-center bg-gradient-to-br from-[#F2D98A] to-[#C9973A] text-[#3A2A0A] shadow-lg ${state === 'opened' ? 'gift-pop' : 'gift-wiggle'}`}>
              <Icon name="gift" size={38} />
            </span>
            {state === 'opened' ? (
              <>
                <h2 id="gift-title" className="text-2xl font-semibold">{t('gift.congrats')}</h2>
                <p className="text-sm text-muted">{title}</p>
                {loc(gift, 'description') && <p className="text-[15px] text-muted-soft leading-relaxed whitespace-pre-line">{loc(gift, 'description')}</p>}
                <p className="gift-amount text-3xl font-bold text-teal-soft tabular-nums" role="status">
                  {t('gift.plus', { n: Number(result?.amountEtb ?? gift.amountEtb).toLocaleString('en-US') })}
                </p>
                <p className="text-xs text-muted">{t('gift.balance', { n: Number(result?.creditEtb ?? 0).toLocaleString('en-US') })}</p>
                <button type="button" data-autofocus className="btn-primary w-full mt-1" onClick={close}>{t('gift.thanks')}</button>
              </>
            ) : state === 'failed' ? (
              <>
                <h2 id="gift-title" className="text-lg font-semibold">{title}</h2>
                <p className="text-sm text-[#F2A7A0]" role="alert">{t('gift.retryText')}</p>
                <div className="flex gap-2 w-full">
                  <button type="button" data-autofocus className="btn-primary flex-1" onClick={open}>{t('gift.retry')}</button>
                  <button type="button" className="btn-ghost" onClick={close}>{t('tokens.no')}</button>
                </div>
              </>
            ) : (
              <>
                <h2 id="gift-title" className="text-lg font-semibold">{title}</h2>
                <p className="text-sm text-muted" role="status">{t('gift.opening')}</p>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
