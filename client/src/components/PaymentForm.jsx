import { useState } from 'react';
import { api, etb, useApi } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';

// Receipt payments that have a minimum amount (Admin › Settings, read from GET /pricing → minimums)
const CONTENT = ['course', 'group', 'group_upgrade', 'course_upgrade'];

/**
 * CBE / Telebirr manual payment: pick method → see amount & account → upload screenshot + reference ID.
 * purpose: 'course' | 'subscription' | 'session' | 'group' (categoryId) | 'group_subscription' (groups = [ids]) | 'topup' (amount = tokens)
 *          | 'group_upgrade' (categoryId + lessons) | 'course_upgrade' (courseId + lessons)   ← "Add new lessons"
 * Token purchases and content payments show the minimum-amount warning and need "I understand" before sending.
 */
export default function PaymentForm({ purpose, amount, courseId, bookingId, categoryId, groups, lessons, onDone }) {
  const { t } = useI18n();
  const accounts = useApi('/payment-accounts');
  const pricing = useApi('/pricing');
  const [method, setMethod] = useState('CBE');
  const [ref, setRef] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const acct = accounts.data?.[method];
  const mins = pricing.data?.minimums;
  const topup = purpose === 'topup';
  const minimum = topup ? mins?.topupEtb : CONTENT.includes(purpose) ? mins?.contentEtb : 0;
  const needsAck = topup || CONTENT.includes(purpose);

  const pickFile = (f) => { setFile(f || null); setPreview(f ? URL.createObjectURL(f) : null); };

  const submit = async (e) => {
    e.preventDefault();
    if (needsAck && !agree) { setMsg({ ok: false, text: t('payx.mustAgree') }); return; }
    setBusy(true); setMsg(null);
    const form = new FormData();
    form.append('purpose', purpose);
    form.append('method', method);
    form.append('referenceId', ref);
    if (courseId) form.append('courseId', courseId);
    if (bookingId) form.append('bookingId', bookingId);
    if (categoryId) form.append('categoryId', categoryId);
    if (topup) form.append('amountEtb', String(amount)); // token purchase: the server checks the range
    if (groups) form.append('groups', JSON.stringify(groups));
    if (lessons) form.append('lessons', JSON.stringify(lessons));
    if (needsAck) form.append('minAck', agree ? '1' : '0');
    form.append('screenshot', file);
    try {
      await api('/payments', { method: 'POST', form });
      setMsg({ ok: true, text: t('pay.done') });
      onDone?.();
    } catch (err) { setMsg({ ok: false, text: err.message }); }
    setBusy(false);
  };

  if (!amount) return <p className="text-sm text-muted">{t('pay.priceSoon')}</p>;
  if (msg?.ok) return <p className="rounded-xl bg-teal-active p-4 text-mint text-sm" role="status">{msg.text}</p>;

  const n = Number(amount).toLocaleString('en-US');
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <fieldset>
        <legend className="text-sm text-muted mb-2">{t('pay.method')}</legend>
        <div className="grid grid-cols-2 gap-3">
          {[['CBE', t('pay.cbe')], ['TELEBIRR', t('pay.telebirr')]].map(([v, l]) => (
            <label key={v} className={`flex items-center gap-2.5 p-3.5 rounded-xl cursor-pointer border ${method === v ? 'border-2 border-teal bg-teal-active/50' : 'border-line-strong'}`}>
              <input type="radio" name="method" value={v} checked={method === v} onChange={() => setMethod(v)} className="accent-teal" />{l}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="rounded-xl bg-ink p-4 text-sm leading-7">
        {topup && (
          <p className="flex flex-wrap items-baseline gap-x-2 mb-1">
            <span className="text-muted">{t('payx.tokensYouGet')}</span><strong className="text-mint text-base">{t('tokens.count', { n })}</strong>
          </p>
        )}
        <span className="text-muted">{t('pay.transferExactly')}</span> <strong className="text-white">{etb(amount)}</strong><br />
        <span className="text-muted">{t('pay.accountName')}:</span> {acct?.name || '—'}<br />
        <span className="text-muted">{method === 'CBE' ? t('pay.cbeAccount') : t('pay.telebirrNumber')}:</span> {acct?.number || '—'}
      </div>
      <label className="label">{t('pay.reference')}
        <input className="input" required value={ref} onChange={(e) => setRef(e.target.value)}
          placeholder={method === 'CBE' ? t('pay.refPlaceholderCbe') : t('pay.refPlaceholderTb')} />
      </label>
      {needsAck && minimum > 0 && (
        <div className="rounded-xl border border-[#5A4A2A] bg-[#241E12] p-3.5 text-[13px] leading-relaxed text-[#F2D98A] flex gap-2.5" role="note">
          <Icon name="lock" size={16} className="mt-0.5 shrink-0" />
          <span>{t(topup ? 'payx.warnTopup' : 'payx.warnContent', { min: minimum.toLocaleString('en-US') })}</span>
        </div>
      )}
      <label className="label">{t('pay.screenshot')}
        <input type="file" accept="image/png,image/jpeg,image/webp" required onChange={(e) => pickFile(e.target.files[0])}
          className="text-sm text-muted-soft file:mr-3 file:rounded-lg file:border-0 file:bg-teal-active file:px-3 file:py-2 file:text-mint" />
      </label>
      {preview && <img src={preview} alt={t('pay.receiptPreview')} className="max-h-48 rounded-xl border border-line object-contain self-start" />}
      {needsAck && (
        <label className="flex items-start gap-2.5 text-sm cursor-pointer min-h-11">
          <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} className="accent-teal w-5 h-5 mt-0.5 shrink-0" />
          <span>{t('payx.understand')}</span>
        </label>
      )}
      {msg && !msg.ok && <p className="text-sm text-[#F2A7A0]" role="alert">{msg.text}</p>}
      <button className="btn-primary" disabled={busy || !file || !ref || (needsAck && !agree)}>{busy ? t('pay.uploading') : t('pay.submit')}</button>
      <p className="text-xs text-muted-dim">{t('pay.note')}</p>
    </form>
  );
}
