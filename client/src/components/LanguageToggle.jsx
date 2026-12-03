import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';

/** Switches between Amharic (default) and English. Compact: a small globe + the short name of the OTHER language (አማ / EN). */
export default function LanguageToggle({ className = '' }) {
  const { t, toggle, lang } = useI18n();
  return (
    <button type="button" onClick={toggle} aria-label={t('lang.aria')} title={t('lang.toggle')}
      className={`relative h-10 min-w-10 px-2.5 rounded-xl border border-line-strong bg-ink-panel flex items-center justify-center gap-1.5 text-[13px] font-semibold hover:border-teal before:absolute before:-inset-1 before:content-[''] ${className}`}>
      <Icon name="globe" size={15} className="text-teal-soft" />
      <span lang={lang === 'am' ? 'en' : 'am'}>{t('lang.short')}</span>
    </button>
  );
}
