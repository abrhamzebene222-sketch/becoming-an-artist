import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n/index.jsx';
import BadgeMedal from './BadgeMedal.jsx';
import Icon from './Icon.jsx';

// "Congratulations" message: shown once for the welcome gift and once for every new badge (study tier or sharing level).
// A short burst of teal / gold pieces around the badge; with "reduce motion" switched on the pieces stay hidden and only the badge pops in.
const PIECES = Array.from({ length: 22 }, (_, i) => {
  const a = (Math.PI * 2 * i) / 22;
  const far = 110 + (i % 3) * 38;
  return {
    x: Math.round(Math.cos(a) * far), y: Math.round(Math.sin(a) * far) - 30, r: (i * 47) % 360,
    c: ['#1FA69B', '#7FE3D9', '#F6DE94', '#BFF5F0', '#E0A877'][i % 5], d: (i % 5) * 60,
  };
});

export default function RewardCelebration({ item, badges, onClose }) {
  const { t } = useI18n();
  const btn = useRef(null);
  useEffect(() => { btn.current?.focus(); }, [item.key]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const info = badges.find((b) => b.key === item.key) || {};
  const name = t(`levels.${item.badge}`);
  const body = item.kind === 'welcome'
    ? t('ach.welcomeBody', { n: item.amountEtb.toLocaleString('en-US') })
    : item.kind === 'study'
      ? t('ach.studyBody', { h: info.hours ?? '', name })
      : t('ach.shareBody', { p: info.percent ?? '', name });

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center p-5 bg-ink-deep/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="ach-title">
      <style>{`
        @keyframes baaPop{0%{transform:scale(.35);opacity:0}60%{transform:scale(1.12);opacity:1}100%{transform:scale(1)}}
        @keyframes baaBit{0%{transform:translate(0,0) rotate(0);opacity:1}100%{transform:translate(var(--x),var(--y)) rotate(var(--r));opacity:0}}
        @keyframes baaRise{0%{transform:translateY(14px);opacity:0}100%{transform:none;opacity:1}}
        @media (prefers-reduced-motion:reduce){.baa-bit{display:none}.baa-pop,.baa-rise{animation:none!important}}
      `}</style>
      <div className="card relative w-full max-w-sm overflow-hidden px-6 pt-8 pb-6 flex flex-col items-center text-center gap-3 border-teal/60 bg-gradient-to-b from-teal-active via-ink-panel to-ink-panel">
        <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-24 w-56 h-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal/25 blur-3xl" />
        <div className="relative w-[132px] h-[132px] grid place-items-center">
          {PIECES.map((p, i) => (
            <span key={i} aria-hidden="true" className="baa-bit absolute left-1/2 top-1/2 w-2 h-3 rounded-[2px]"
              style={{ background: p.c, '--x': `${p.x}px`, '--y': `${p.y}px`, '--r': `${p.r}deg`, animation: `baaBit 1.5s ease-out ${p.d}ms both` }} />
          ))}
          <span className="baa-pop" style={{ animation: 'baaPop .7s cubic-bezier(.2,.9,.3,1.2) both' }}>
            <BadgeMedal badge={item.badge} unlocked size={124} />
          </span>
        </div>
        <div className="baa-rise flex flex-col items-center gap-2" style={{ animation: 'baaRise .6s ease-out .35s both' }}>
          <h2 id="ach-title" className="text-2xl font-semibold text-mint-pale">{t('ach.congrats')}</h2>
          <p className="text-lg font-semibold">{name}</p>
          <p className="text-sm text-muted-soft leading-relaxed">{body}</p>
          {item.amountEtb > 0 && (
            <span className="inline-flex items-center gap-2 rounded-full border border-teal/50 bg-ink-deep px-4 py-2 text-teal-soft font-semibold">
              <Icon name="coin" size={18} />{t('ach.tokensGift', { n: item.amountEtb.toLocaleString('en-US') })}
            </span>
          )}
        </div>
        <button ref={btn} type="button" className="btn-primary justify-center w-full mt-2" onClick={onClose}>{t('ach.continue')}</button>
      </div>
    </div>
  );
}
