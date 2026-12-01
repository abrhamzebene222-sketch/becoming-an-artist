import { LEVELS } from '../lib/badges.js';

// Original badge artwork: a rounded polygon medal whose number of sides and metal grow with the level, with a small drawing inside.
// Locked badges are faded and grey with a little padlock. Colours of the ring come from the level; the inside follows the app's dark theme.
const polygon = (sides, r, cx = 48, cy = 48) =>
  Array.from({ length: sides }, (_, i) => {
    const a = (Math.PI * 2 * i) / sides - Math.PI / 2;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

const GLYPHS = {
  // pencil
  sketcher: <><path d="M32 64l3-11 24-24a4 4 0 0 1 6 0l2 2a4 4 0 0 1 0 6L43 61z" /><path d="M54 34l8 8M35 53l8 8" /></>,
  // a free line
  line: <><path d="M26 58c8-22 14-22 20-6s12 12 24-14" /><circle cx="26" cy="58" r="2.5" fill="currentColor" /></>,
  // a sphere shaded on one side
  shade: <><circle cx="48" cy="48" r="19" /><path d="M48 29a19 19 0 0 1 0 38z" fill="currentColor" /></>,
  // three paint drops
  colour: <><path d="M34 52c0-6 5-10 5-14 0 4 5 8 5 14a5 5 0 0 1-10 0z" /><path d="M52 62c0-7 6-12 6-17 0 5 6 10 6 17a6 6 0 0 1-12 0z" /><path d="M50 40c0-4 3-6 3-9 0 3 3 5 3 9a3 3 0 0 1-6 0z" /></>,
  // a frame with rule-of-thirds lines
  composer: <><rect x="27" y="30" width="42" height="36" rx="3" /><path d="M41 30v36M55 30v36M27 42h42M27 54h42" /><circle cx="55" cy="42" r="3" fill="currentColor" /></>,
  // a star
  master: <path d="M48 27l6.2 12.6 13.9 2-10 9.8 2.4 13.8L48 58.6 35.5 65.2l2.4-13.8-10-9.8 13.9-2z" />,
};

// Pass `badge` (a key of LEVELS, e.g. "shade") or the old `levelIndex`.
export default function BadgeMedal({ levelIndex, badge, unlocked, size = 88, className = '' }) {
  const lv = (badge && LEVELS.find((l) => l.key === badge)) || LEVELS[levelIndex] || LEVELS[0];
  const [light, dark] = lv.tint;
  const id = `bm-${lv.key}`;
  return (
    <div className={`relative ${className}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden="true"
        style={unlocked
          ? { filter: `drop-shadow(0 4px 10px ${dark}66)` }
          : { filter: 'grayscale(1)', opacity: 0.34 }}>
        <defs>
          <linearGradient id={`${id}-ring`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={light} /><stop offset="1" stopColor={dark} /></linearGradient>
          <radialGradient id={`${id}-face`} cx="0.35" cy="0.3" r="0.9"><stop offset="0" stopColor="#1E3B37" /><stop offset="1" stopColor="#0D1514" /></radialGradient>
        </defs>
        <polygon points={polygon(lv.sides, 44)} fill={`url(#${id}-ring)`} stroke={`url(#${id}-ring)`} strokeWidth="6" strokeLinejoin="round" />
        <circle cx="48" cy="48" r="32" fill={`url(#${id}-face)`} stroke={light} strokeOpacity="0.55" strokeWidth="1.5" />
        <circle cx="48" cy="48" r="28" fill="none" stroke={light} strokeOpacity="0.18" strokeWidth="1" strokeDasharray="2 3" />
        <g fill="none" stroke={light} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ color: light }}>{GLYPHS[lv.key]}</g>
      </svg>
      {!unlocked && (
        <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-ink-deep border border-line-strong grid place-items-center text-muted">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
        </span>
      )}
    </div>
  );
}
