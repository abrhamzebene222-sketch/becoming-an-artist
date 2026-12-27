import { useApi } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';

/**
 * Buy Artwork → the owner's Telegram chat with the message already typed. Sell Artwork → the form inside the bot.
 * The links come from the server (Admin › Telegram bot), so nothing is shown until the bot is set up.
 */
export default function ArtButtons({ stacked = false, className = '' }) {
  const { t } = useI18n();
  const { buyUrl, sellUrl } = useApi('/promos').data?.telegram || {};
  if (!buyUrl && !sellUrl) return null;
  const size = 'py-2.5 px-3 text-sm no-underline min-h-11';
  return (
    <div role="group" aria-label={t('art.title')} className={`grid gap-2.5 ${stacked ? '' : 'grid-cols-2'} ${className}`}>
      {buyUrl && <a href={buyUrl} target="_blank" rel="noreferrer" className={`btn-primary ${size}`}><Icon name="image" size={16} />{t('art.buy')}</a>}
      {sellUrl && <a href={sellUrl} target="_blank" rel="noreferrer" className={`btn-ghost ${size}`}><Icon name="brush" size={16} />{t('art.sell')}</a>}
    </div>
  );
}
