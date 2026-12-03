import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';

const n = (v) => Number(v || 0).toLocaleString('en-US');

/**
 * The self-evaluation card under a lesson (signed-in students only).
 *   1. "Buy the self-evaluation document for this lesson"
 *   2. tap → two choices: "Unlock with tokens" (pay now) or "Add to cart" (save it for later)
 *   3. bought → "Open self-evaluation document";  saved → it waits in Menu › Self-Evaluation
 * The server decides every price again when the purchase is confirmed.
 */
export default function SelfEvalBuy({ lessonId }) {
  const { t } = useI18n();
  const info = useApi(`/self-evals/lesson/${lessonId}`, [lessonId]);
  const [step, setStep] = useState('idle'); // idle | choose | confirm | working
  const [err, setErr] = useState('');
  const d = info.data;
  if (!d) return null;

  const enough = d.balance >= d.priceEtb;
  const buy = async () => {
    setStep('working'); setErr('');
    try {
      await api('/self-evals/buy', { method: 'POST', body: { lessonIds: [lessonId] } });
      setStep('idle'); info.reload();
    } catch (e) { setErr(e.message); setStep('confirm'); info.reload(); }
  };
  const save = async () => {
    setErr('');
    try { await api('/self-evals/cart', { method: 'POST', body: { lessonId } }); setStep('idle'); info.reload(); }
    catch (e) { setErr(e.message); }
  };
  const unsave = async () => {
    setErr('');
    try { await api(`/self-evals/cart/${lessonId}`, { method: 'DELETE' }); info.reload(); }
    catch (e) { setErr(e.message); }
  };

  const shell = 'card p-4 flex flex-col gap-3';
  if (!d.prepared) {
    return (
      <section className={shell} aria-label={t('selfEval.lessonBtn')}>
        <p className="flex items-start gap-2 text-sm text-muted"><Icon name="file" size={16} className="mt-0.5 shrink-0" />{t('selfEval.notPrepared')}</p>
      </section>
    );
  }
  if (d.owned) {
    return (
      <section className={shell} aria-label={t('selfEval.lessonBtn')}>
        <Link to={`/self-evals/${d.evalId}`} className="btn-primary justify-center"><Icon name="file" size={16} />{t('selfEval.openDoc')}</Link>
      </section>
    );
  }
  return (
    <section className={shell} aria-label={t('selfEval.lessonBtn')}>
      {step === 'idle' && (
        <>
          <button type="button" className="btn-ghost justify-center" onClick={() => { setErr(''); setStep('choose'); info.reload(); }}>
            <Icon name="file" size={16} />{t('selfEval.lessonBtn')}
          </button>
          {d.inCart && (
            <p className="flex items-center justify-between gap-3 flex-wrap text-sm text-muted-soft">
              <span className="flex items-center gap-2"><Icon name="check" size={14} className="text-teal-soft" />{t('selfEval.savedLater')}</span>
              <span className="flex gap-3">
                <Link to="/self-evals" className="underline text-teal-soft">{t('selfEval.goToList')}</Link>
                <button type="button" className="underline text-muted" onClick={unsave}>{t('selfEval.removeCart')}</button>
              </span>
            </p>
          )}
          {err && <p className="text-sm text-[#F2A7A0]" role="alert">{err}</p>}
        </>
      )}
      {step === 'choose' && (
        <>
          <p className="text-sm text-muted-soft">{t('selfEval.chooseHow')}</p>
          <button type="button" className="btn-primary justify-center" onClick={() => { setErr(''); setStep('confirm'); }}>
            {d.priceEtb > 0 ? t('selfEval.unlockTokens', { n: n(d.priceEtb) }) : t('selfEval.getFree')}
          </button>
          {d.inCart
            ? <button type="button" className="btn-ghost justify-center" onClick={unsave}>{t('selfEval.removeCart')}</button>
            : <button type="button" className="btn-ghost justify-center" onClick={save}><Icon name="plus" size={16} />{t('selfEval.addCart')}</button>}
          <button type="button" className="text-sm text-muted underline self-start" onClick={() => setStep('idle')}>{t('tokens.no')}</button>
          {err && <p className="text-sm text-[#F2A7A0]" role="alert">{err}</p>}
        </>
      )}
      {(step === 'confirm' || step === 'working') && (
        <div className="flex flex-col gap-3" role="group" aria-label={t('selfEval.lessonBtn')}>
          <p className="text-sm">{t('tokens.confirm', { n: n(d.priceEtb), have: t('tokens.count', { n: n(d.balance) }) })}</p>
          {!enough && (
            <p className="text-sm text-[#F2D98A]">
              {t('tokens.notEnough', { n: n(d.priceEtb - d.balance) })}{' '}
              <Link to="/rewards" className="underline text-teal-soft">{t('tokens.buyMore')}</Link>
            </p>
          )}
          {err && <p className="text-sm text-[#F2A7A0]" role="alert">{err}</p>}
          <div className="flex gap-2 flex-wrap">
            <button type="button" className="btn-primary" disabled={step === 'working' || !enough} onClick={buy}>{step === 'working' ? t('tokens.working') : t('selfEval.yes')}</button>
            {!d.inCart && <button type="button" className="btn-ghost" disabled={step === 'working'} onClick={save}>{t('selfEval.addCart')}</button>}
            <button type="button" className="btn-ghost" disabled={step === 'working'} onClick={() => setStep('idle')}>{t('tokens.no')}</button>
          </div>
        </div>
      )}
    </section>
  );
}
