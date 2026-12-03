import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';
import { Sk } from './Skeleton.jsx';

/**
 * The student's token balance as ONE slim row (≈68px): coin in a teal circle · the number, big · a tiny muted hint.
 * The whole card opens the tokens page (/rewards: balance, history, buy tokens). At 0 the hint becomes a "Buy tokens" action.
 * Used on the Dashboard and in the Catalog.   balance: number, or null while unknown (shows a placeholder)
 */
export default function TokenBalanceCard({ balance, className = '' }) {
  const { t } = useI18n();
  const known = typeof balance === 'number';
  const zero = known && balance <= 0;
  return (
    <Link to="/rewards" aria-label={known ? t('tokenCard.aria', { n: balance.toLocaleString('en-US') }) : t('tokenCard.title')}
      className={`group relative flex items-center gap-3 min-h-[68px] rounded-2xl px-3.5 py-2.5 border border-teal/40 bg-gradient-to-r from-teal-active/80 via-ink-panel to-ink-panel shadow-[0_0_0_1px_rgb(var(--c-teal)/0.08),0_8px_24px_-12px_rgb(var(--c-teal)/0.55)] hover:border-teal transition-colors no-underline ${className}`}>
      <span className="w-10 h-10 rounded-full bg-teal/20 ring-1 ring-teal/50 grid place-items-center text-teal-soft shrink-0">
        <Icon name="coin" size={20} />
      </span>
      <span className="flex flex-col leading-none shrink-0 min-w-[3.5rem]">
        {known
          ? <span className="text-[26px] font-bold text-white tabular-nums tracking-tight">{balance.toLocaleString('en-US')}</span>
          : <Sk className="h-6 w-14" />}
        <span className="text-[11px] text-teal-soft mt-1">{t('tokenCard.unit')}</span>
      </span>
      <span className="flex-1 min-w-0 flex justify-end">
        {zero ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-teal text-[#0B1312] text-[12px] font-semibold px-3 py-1.5 whitespace-nowrap">
            <Icon name="plus" size={13} />{t('tokenCard.buy')}
          </span>
        ) : (
          <span className="text-[12px] leading-[1.3] text-muted text-right line-clamp-2 max-w-[13rem] break-words">{t('tokenCard.hint')}</span>
        )}
      </span>
      <Icon name="chevronRight" size={16} className="text-muted-dim group-hover:text-teal-soft shrink-0" />
    </Link>
  );
}
