import { useEffect, useState } from 'react';
import { getBusy, onBusyChange } from '../api.js';
import { useProgress } from '../lib/progressStore.js';
import { useI18n } from '../i18n/index.jsx';
import Icon from './Icon.jsx';

/**
 * The only loading signal in the student app: a thin line at the very top and a tiny label.
 * Never covers content and never blocks a tap. "Syncing…" appears only if the work takes more than half a second,
 * so quick refreshes are invisible. Offline and "will retry" notes stay until things are fine again.
 */
export default function SyncStatus() {
  const { t } = useI18n();
  const { status } = useProgress();
  const [busy, setBusy] = useState(getBusy() > 0);
  const [online, setOnline] = useState(typeof navigator === 'undefined' || navigator.onLine !== false);
  const [slow, setSlow] = useState(false);

  useEffect(() => onBusyChange((n) => setBusy(n > 0)), []);
  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  const working = online && (busy || status === 'syncing');
  useEffect(() => {
    if (!working) { setSlow(false); return undefined; }
    const timer = setTimeout(() => setSlow(true), 500);
    return () => clearTimeout(timer);
  }, [working]);

  let note = null;
  if (!online || status === 'offline') note = { key: 'sync.offline', icon: 'wifiOff', tone: 'text-[#F2D98A]' };
  else if (status === 'error') note = { key: 'sync.error', icon: 'wifiOff', tone: 'text-[#F2D98A]' };
  else if (slow) note = { key: 'sync.syncing', tone: 'text-muted-soft' };

  return (
    <>
      <div aria-hidden="true" className={`pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top,0px)] z-[60] h-0.5 overflow-hidden transition-opacity duration-300 ${slow && working ? 'opacity-100' : 'opacity-0'}`}>
        <div className="ba-sync-line h-full w-1/3 rounded-full bg-gradient-to-r from-transparent via-teal-soft to-transparent" style={{ animation: 'ba-sync-line 1.3s ease-in-out infinite' }} />
      </div>
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top,0px)+0.375rem)] z-[60] flex justify-center px-3">
        {note && (
          <span className={`ba-fade-in inline-flex items-center gap-1.5 rounded-full border border-line bg-ink-deep/90 backdrop-blur px-2.5 py-0.5 text-[11px] ${note.tone}`}>
            {note.icon && <Icon name={note.icon} size={11} />}{t(note.key)}
          </span>
        )}
      </div>
    </>
  );
}
