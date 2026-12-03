import { useEffect, useState } from 'react';
import { useApi, etb } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import PaymentForm from './PaymentForm.jsx';
import Icon from './Icon.jsx';

const PRESETS = [500, 1000, 2000, 5000];

/**
 * Buy tokens: choose an amount (1 ETB = 1 token), then the usual CBE / Telebirr receipt form.
 * The smallest purchase comes from Admin › Settings (GET /pricing → topup.min); the field starts at that minimum.
 * `compact` = inside another payment screen (no card frame, smaller title).
 */
export default function TokenTopUp({ onDone, compact = false }) {
  const { t } = useI18n();
  const pricing = useApi('/pricing');
  const min = pricing.data?.topup?.min ?? null;
  const max = pricing.data?.topup?.max ?? null;
  const [raw, setRaw] = useState('');
  const [step, setStep] = useState('choose');
  useEffect(() => { if (min && !raw) setRaw(String(min)); }, [min]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = Number(raw);
  const valid = min != null && Number.isInteger(n) && n >= min && n <= max;
  const presets = min ? [...new Set([min, ...PRESETS.filter((p) => p > min)])].slice(0, 4) : [];

  const body = (
    <>
      {compact ? <h3 className="font-semibold">{t('tokens.buyTitle')}</h3> : <h2 className="text-lg font-semibold">{t('tokens.buyTitle')}</h2>}
      <p className="flex gap-2 rounded-xl bg-teal-active/30 border border-teal/30 p-3 text-[13px] leading-relaxed text-mint">
        <Icon name="gift" size={16} className="mt-0.5 shrink-0 text-teal-soft" />{t('payx.tokenTip')}
      </p>
      {!compact && <p className="text-sm text-muted-soft">{t('tokens.buyText')}</p>}
      {step === 'choose' ? (
        <>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button key={p} type="button" onClick={() => setRaw(String(p))}
                className={`px-3.5 py-2 rounded-xl text-sm border ${n === p ? 'border-2 border-teal bg-teal-active/50' : 'border-line-strong'}`}>{t('tokens.count', { n: p.toLocaleString('en-US') })}</button>
            ))}
          </div>
          <label className="label">{t('tokens.amount')}
            <input type="number" inputMode="numeric" min={min ?? undefined} max={max ?? undefined} step="1" className="input" value={raw} onChange={(e) => setRaw(e.target.value)} />
          </label>
          {min != null && (
            <p className={`text-xs ${raw && !valid ? 'text-[#F2A7A0]' : 'text-muted-dim'}`}>
              {raw && !valid ? t('tokens.invalid', { min, max }) : t('payx.topupMin', { min: min.toLocaleString('en-US') })}
            </p>
          )}
          {valid && <p className="text-sm text-muted-soft">{t('payx.topupSend', { n: n.toLocaleString('en-US'), amount: etb(n) })}</p>}
          <button type="button" className="btn-primary self-start" disabled={!valid} onClick={() => setStep('pay')}>{t('tokens.continue')}</button>
        </>
      ) : (
        <>
          <p className="text-sm text-mint">{t('tokens.youGet', { n: n.toLocaleString('en-US') })}</p>
          <PaymentForm purpose="topup" amount={n} onDone={onDone} />
          <button type="button" className="btn-ghost self-start text-sm" onClick={() => setStep('choose')}>{t('tokens.change')}</button>
        </>
      )}
    </>
  );
  return compact ? <div className="flex flex-col gap-3">{body}</div> : <section className="card p-5 flex flex-col gap-3">{body}</section>;
}
