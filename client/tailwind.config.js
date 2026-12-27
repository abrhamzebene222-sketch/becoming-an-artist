/** Brand palette taken from the "Becoming an Artist" logo.
 *  Every colour is a CSS variable (RGB channels) so a whole screen can be re-themed by adding a class —
 *  see `.theme-light` and `.theme-kids` (Young Artists Club) in src/index.css. Opacity modifiers like bg-ink/60 still work. */
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: v('ink'), deep: v('ink-deep'), panel: v('ink-panel'), field: v('ink') },
        line: { DEFAULT: v('line'), strong: v('line-strong') },
        teal: { DEFAULT: v('teal'), dark: v('teal-dark'), active: v('teal-active'), soft: v('teal-soft') },
        mint: { DEFAULT: v('mint'), pale: v('mint-pale') },
        // text on the page · strongest text (headings) · text on a solid teal button
        fg: { DEFAULT: v('fg'), soft: v('fg-soft') },
        strong: v('strong'),
        'on-teal': v('on-teal'),
        danger: { DEFAULT: v('danger'), line: v('danger-line'), bg: v('danger-bg'), pill: v('danger-pill') },
        warn: { DEFAULT: v('warn'), bg: v('warn-bg'), tint: v('warn-tint'), line: v('warn-line'), edge: v('warn-edge') },
        info: { DEFAULT: v('info'), soft: v('info-soft'), bar: v('info-bar') },
        muted: { DEFAULT: v('muted'), soft: v('muted-soft'), dim: v('muted-dim') },
      },
      fontFamily: {
        sans: ['Inter', '"Noto Sans Ethiopic"', 'Nyala', 'system-ui', 'sans-serif'],
        script: ['"Great Vibes"', 'cursive'],
        kids: ['Fredoka', '"Noto Sans Ethiopic"', 'Nyala', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
