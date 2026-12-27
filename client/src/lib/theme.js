// Light / Dark / System. The choice is remembered on this device; "system" (the default) follows the phone, also while the app is open.
// The colours are the CSS variables in index.css: Light = class "theme-light" on <html>, Dark = no class.
// public/theme-init.js does the same before the first paint, so the page never flashes in the wrong theme (KEEP IN SYNC).
import { useSyncExternalStore } from 'react';

const KEY = 'baa_theme';
export const THEMES = ['light', 'dark', 'system'];
const COLORS = { light: '#F3F8F7', dark: '#111B1A' };   // phone status bar / browser bar = --c-ink
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

function readStored() {
  try { const v = localStorage.getItem(KEY); return THEMES.includes(v) ? v : 'system'; } catch { return 'system'; }
}

let choice = readStored();
const listeners = new Set();

const resolved = () => (choice === 'system' ? (media?.matches ? 'light' : 'dark') : choice);
export const themeColor = () => COLORS[resolved()];

function apply() {
  const root = document.documentElement;
  root.classList.toggle('theme-light', resolved() === 'light');
  // While a Young Artists Club page is open it owns the bar colour (lib/useKidsTheme.js)
  if (!root.classList.contains('theme-kids')) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor());
}

export function startTheme() {
  apply();
  media?.addEventListener?.('change', apply);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });   // the phone's theme may have changed in the background
}

export function setTheme(value) {
  choice = THEMES.includes(value) ? value : 'system';
  try { localStorage.setItem(KEY, choice); } catch { /* private mode: works until the app is closed */ }
  apply();
  listeners.forEach((fn) => fn());
}

export const useTheme = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => choice);
