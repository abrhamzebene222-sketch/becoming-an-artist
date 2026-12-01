// The level / badge ladder shown on the dashboard. Order = level order; the first badge (beginner) is unlocked from the start.
// Names live in the translation files (levels.<key>). Which badge belongs to which reward (study tiers, sharing levels) is decided in server/src/rewards.js.
export const LEVELS = [
  { key: 'sketcher', sides: 6, tint: ['#E0A877', '#8C5A34'] },   // copper
  { key: 'line', sides: 7, tint: ['#D2E0DD', '#7C9893'] },       // silver
  { key: 'shade', sides: 8, tint: ['#7FE3D9', '#1FA69B'] },      // brand teal
  { key: 'colour', sides: 9, tint: ['#BFF5F0', '#168078'] },     // deep teal + mint
  { key: 'composer', sides: 10, tint: ['#F6DE94', '#C99A2E'] },  // gold
  { key: 'master', sides: 12, tint: ['#FFF3C2', '#E0A100'] },    // bright gold
];

// Shown before the first answer from the server arrives (very first launch, no saved copy yet): the same grid, only the beginner badge open.
// Real hours / percentages come from the server (see server/src/rewards.js) and replace these as soon as they are known.
export const DEFAULT_BADGES = [
  { key: 'start', kind: 'start', badge: 'sketcher', unlocked: true, progress: 100 },
  { key: 'study20', kind: 'study', badge: 'line', unlocked: false, hours: 20, paidOnly: false, progress: 0, haveHours: 0 },
  { key: 'study50', kind: 'study', badge: 'shade', unlocked: false, hours: 50, paidOnly: true, progress: 0, haveHours: 0 },
  { key: 'study100', kind: 'study', badge: 'colour', unlocked: false, hours: 100, paidOnly: true, progress: 0, haveHours: 0 },
  { key: 'share25', kind: 'share', badge: 'composer', unlocked: false, percent: 25, progress: 0 },
  { key: 'share100', kind: 'share', badge: 'master', unlocked: false, percent: 100, progress: 0 },
];
