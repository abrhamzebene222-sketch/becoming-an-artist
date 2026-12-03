import { useEffect, useRef } from 'react';
import { registerBackHandler } from '../lib/backButton.js';

/**
 * Small accessible dialog: role="dialog", focus moves into it and back to where it was when it closes,
 * Esc / the phone's Back button / a tap on the dark backdrop close it, and Tab stays inside.
 *   <Modal labelledBy="id-of-title" onClose={…} className="max-w-md">…</Modal>
 */
export default function Modal({ labelledBy, onClose, children, className = '', panelClassName = 'card p-6' }) {
  const panel = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const before = document.activeElement;
    const first = panel.current?.querySelector('[data-autofocus]') || panel.current;
    first?.focus?.({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current?.(); return; }
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')];
      if (!items.length) return;
      const [a, z] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    window.addEventListener('keydown', onKey);
    const unregister = registerBackHandler(() => { closeRef.current?.(); return true; });
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      unregister();
      document.body.style.overflow = prev;
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) closeRef.current?.(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={labelledBy} tabIndex={-1}
        className={`${panelClassName} w-full max-h-[90vh] overflow-y-auto outline-none ${className}`}>
        {children}
      </div>
    </div>
  );
}
