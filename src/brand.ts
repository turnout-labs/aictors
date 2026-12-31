// The Aictors marks, inlined so nothing loads from the network. docs/brand.md
// is the source for their use. The glyph is a persona (a head over shoulders)
// with a check mark in place of a face: an AI user who brings back a verdict.
// The lockup is one colour and takes the text's: ink on light grounds, paper
// on dark ones. The icon is the glyph on a navy tile with a script-blue head.
// Do not redraw them or change their proportions.

const HEAD = 'M128 24a52 52 0 1 1 0 104a52 52 0 1 1 0-104zM102 76l18 18l34-34l10 10l-44 44l-28-28z';
const SHOULDERS = 'M40 232c0-48.6 39.4-88 88-88s88 39.4 88 88z';
const GLYPH = `${HEAD}${SHOULDERS}`;

/** Brand colours, for the few places that cannot read the CSS tokens. */
export const BRAND = {
  ink: '#1d2340',
  paper: '#ffffff',
  revBlue: '#cfe0f5',
} as const;

const WORDMARK =
  '<text x="268" y="176" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="168" font-weight="800" letter-spacing="-8">aictors</text>';

/** The lockup (glyph and wordmark); its height comes from the page's CSS. */
export const lockupSvg = (): string =>
  `<svg class="lockup" viewBox="0 0 880 256" fill="currentColor" role="img" aria-label="Aictors"><path fill-rule="evenodd" d="${GLYPH}"></path>${WORDMARK}</svg>`;

/** The app icon, for a tab's favicon. */
export const iconSvg = (): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><rect width="256" height="256" rx="56" fill="${BRAND.ink}"/><g transform="translate(40 40) scale(0.6875)"><path fill="${BRAND.revBlue}" fill-rule="evenodd" d="${HEAD}"/><path fill="${BRAND.paper}" d="${SHOULDERS}"/></g></svg>`;
