import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, etb, useApi } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import PaymentForm from './PaymentForm.jsx';
import TokenTopUp from './TokenTopUp.jsx';
import Icon from './Icon.jsx';

/**
 * How to pay for content (a course, a group, or "Add new lessons"). Three options side by side, one open at a time:
 *   1. Pay with my tokens          — when the balance is enough (no minimum amount)
 *   2. Pay by receipt (CBE/Telebirr) — only when the amount reaches the minimum receipt payment (Admin › Settings)
 *   3. Buy tokens                   — minimum token purchase, with a short tip on why tokens are handy
 * props: amount, purpose, courseId / categoryId, lessons (upgrade selection), credit (balance),
 *        redeem (body for POST /credits/redeem, or null), tokenAmount (token price when it differs, e.g. a course after
 *        some of its lessons were bought one by one), selectable (the student can tick more lessons), onDone(kind)
 */
export default function ContentPayOptions({ amount, tokenAmount, purpose, courseId, categoryId, lessons, credit = 0, redeem, selectable = false, onDone }) {
  const { t } = useI18n();
  const pricing = useApi('/pricing');
  const min = pricing.data?.minimums?.contentEtb;
  const tokens = tokenAmount ?? amount;
  const canTokens = !!redeem && tokens > 0 && credit >= tokens;
  const canReceipt = min != null && amount >= min;
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  // first open: tokens when the balance is enough, else the receipt when allowed, else buying tokens
  useEffect(() => { if (open === null && min != null) setOpen(canTokens ? 'tokens' : canReceipt ? 'receipt' : 'topup'); }, [min]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open === 'receipt' && min != null && !canReceipt) setOpen(canTokens ? 'tokens' : 'topup'); }, [canReceipt]); // eslint-disable-line react-hooks/exhaustive-deps

  const payTokens = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api('/credits/redeem', { method: 'POST', body: redeem });
      setMsg({ ok: true, text: t('detail.creditDone') });
      onDone?.('tokens', r);
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  };

  if (msg?.ok) return <p className="rounded-xl bg-teal-active p-4 text-mint text-sm" role="status">{msg.text}</p>;

  const row = (key, icon, title, note, children, disabled = false) => (
    <div className={`rounded-xl border ${open === key ? 'border-teal bg-teal-active/20' : 'border-line-strong'}`}>
      <button type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? '' : key)}
        className={`w-full flex items-center gap-3 p-3.5 text-left min-h-12 ${disabled ? 'opacity-70' : ''}`}>
        <span className="w-9 h-9 rounded-full bg-teal-active grid place-items-center text-teal-soft shrink-0"><Icon name={icon} size={17} /></span>
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-[15px] leading-snug">{title}</span>
          {note && <span className="block text-xs text-muted mt-0.5 leading-snug">{note}</span>}
        </span>
        <Icon name={open === key ? 'chevronUp' : 'chevronDown'} size={16} className="text-muted shrink-0" />
      </button>
      {open === key && <div className="px-3.5 pb-4 flex flex-col gap-3">{children}</div>}
    </div>
  );

  return (
    <div className="flex flex-col gap-2.5">
      {redeem && tokens > 0 && row('tokens', 'coin', t('payx.payTokensTitle'),
        canTokens ? t('payx.payTokensNote', { n: tokens.toLocaleString('en-US'), have: credit.toLocaleString('en-US') }) : t('payx.payTokensShort', { n: (tokens - credit).toLocaleString('en-US') }),
        canTokens ? (
          <>
            {msg && !msg.ok && <p className="text-sm text-[#F2A7A0]" role="alert">{msg.text}</p>}
            <button type="button" className="btn-primary" disabled={busy} onClick={payTokens}>
              {busy ? t('tokens.working') : t('payx.payTokensButton', { n: tokens.toLocaleString('en-US') })}
            </button>
          </>
        ) : <button type="button" className="btn-ghost self-start text-sm" onClick={() => setOpen('topup')}>{t('tokens.buyMore')}</button>,
        !canTokens)}

      {row('receipt', 'card', selectable ? t('payx.receiptSelectedTitle') : t('payx.receiptTitle'),
        min == null ? '' : canReceipt ? t('payx.receiptNote', { amount: etb(amount) }) : t('payx.receiptMin', { min: etb(min) }),
        canReceipt ? (
          <PaymentForm purpose={purpose} amount={amount} courseId={courseId} categoryId={categoryId} lessons={lessons}
            onDone={() => onDone?.('receipt')} />
        ) : (
          <p className="text-sm text-[#F2D98A] leading-relaxed">
            {t('payx.receiptMinLong', { min: etb(min || 0), amount: etb(amount) })}{' '}
            {selectable ? t('payx.selectMoreHint') : ''}
          </p>
        ),
        !canReceipt)}

      {row('topup', 'gift', t('payx.buyTokensTitle'), min == null ? '' : t('payx.buyTokensNote', { min: (pricing.data?.topup?.min || 0).toLocaleString('en-US') }),
        <TokenTopUp compact onDone={() => onDone?.('topup')} />)}

      <p className="text-xs text-muted-dim"><Link to="/rewards" className="text-teal-soft">{t('payx.tokenPage')}</Link></p>
    </div>
  );
}
