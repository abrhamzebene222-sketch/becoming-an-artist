// Picture names: "Image N" is automatic (N restarts in every lesson), the admin adds an optional title.
// Students see "Image 2 — {title}", or just "Image 2" when the title is empty.

/** Picture numbers in reading order. Works for student blocks (id, imageUrl) and editor blocks (_k, image). */
export function imageNumbers(blocks = []) {
  const out = {};
  let n = 0;
  for (const b of blocks) {
    if ((b.type === 'image' || b.type === 'step') && (b.imageUrl || b.image?.url)) { n += 1; out[b.id ?? b._k ?? b._id] = n; }
  }
  return out;
}

/** "Image 2 — Title", or "Image 2" when there is no title. Empty string when the block has no number. */
export function imageLabel(n, title = '') {
  if (!n) return '';
  const t = String(title || '').trim();
  return t ? `Image ${n} \u2014 ${t}` : `Image ${n}`;
}
