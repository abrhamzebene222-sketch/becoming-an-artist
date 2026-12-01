// Small progress pieces. Widths and arcs animate (CSS transition), so new numbers glide into place instead of jumping.

/** Thin teal bar. `value` is 0–100. */
export function ProgressBar({ value = 0, label, className = '', height = 'h-2' }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label}
      className={`${height} rounded-full bg-ink-deep border border-line overflow-hidden ${className}`}>
      <div className="h-full rounded-full bg-gradient-to-r from-teal-dark via-teal to-teal-soft transition-[width] duration-700 ease-out"
        style={{ width: `${v}%` }} />
    </div>
  );
}

/** Circular progress with the percentage in the middle. */
export function ProgressRing({ value = 0, size = 84, stroke = 7, label }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label}
      className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-line-strong))" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-teal-soft))" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: 'stroke-dashoffset .8s ease-out' }} />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-lg font-semibold">{v}<span className="text-xs text-muted ml-px">%</span></span>
    </div>
  );
}
