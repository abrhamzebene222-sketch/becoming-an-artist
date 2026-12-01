/**
 * Small, quiet labels for "Free" and for prices.
 * Rules: they never grow, never wrap, never push a title around (shrink-0 + whitespace-nowrap),
 * and they stay compact so the course / group title always has priority.
 */
const BASE = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap shrink-0';

/** "Free" / "Free preview" — shown INSTEAD of a price on free content (never "0 ETB"). */
export function FreeChip({ children, className = '' }) {
  return <span className={`${BASE} border border-teal/60 bg-teal-active/40 text-teal-soft font-semibold ${className}`}>{children}</span>;
}

/** A price, shown as a compact outlined pill (not a loud button). */
export function PriceChip({ children, className = '' }) {
  return <span className={`${BASE} border border-line-strong text-muted-soft font-medium ${className}`}>{children}</span>;
}
