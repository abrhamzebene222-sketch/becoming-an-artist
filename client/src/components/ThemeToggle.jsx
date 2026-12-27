import { useI18n } from '../i18n/index.jsx';
import { THEMES, setTheme, useTheme } from '../lib/theme.js';
import Icon from './Icon.jsx';

const ICON = { light: 'sun', dark: 'moon', system: 'phone' };

/** Light · Dark · System (follows the phone). compact = icons only (login page). */
export default function ThemeToggle({ compact = false }) {
  const { t } = useI18n();
  const theme = useTheme();
  return (
    <div role="group" aria-label={t('theme.title')} title={t('theme.systemHint')}
      className={`grid grid-cols-3 gap-1 rounded-xl border border-line-strong bg-ink-panel p-1 ${compact ? 'w-32' : 'w-full'}`}>
      {THEMES.map((v) => (
        <button key={v} type="button" aria-pressed={theme === v} aria-label={t(`theme.${v}`)} onClick={() => setTheme(v)}
          className={`rounded-lg flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold leading-tight ${compact ? 'h-8' : 'min-h-11'} ${theme === v ? 'bg-teal-active text-strong' : 'text-muted hover:text-strong'}`}>
          <Icon name={ICON[v]} size={15} />{!compact && t(`theme.${v}`)}
        </button>
      ))}
    </div>
  );
}
