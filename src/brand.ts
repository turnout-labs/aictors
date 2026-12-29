// The Aictors marks, inlined so nothing loads from the network. docs/brand.md
// is the source for their use. The glyph is the word "Ai" with its i drawn as a
// profile icon: an actor, head and shoulders. The crossbar of the A is a
// director's tick. The whole mark leans forwards 10 degrees and every letter is
// drawn with one stroke width. In the lockup the glyph is the start of the
// name, and "ctors" completes it as outlines, so it looks the same on every
// system. The lockup is one colour and takes the text's: ink on light grounds,
// paper on dark ones. The icon is the glyph on a stack of revision pages, on a
// navy desk. Do not redraw them or change their proportions.

const LETTER_A =
  'M135.4,206.5l-14.7,-61l-38,41.8l-21.1,-23.9l-25.6,43.1h-31l93,-157h27.1l37.7,157zM113.2,114.1l-6.4,-26.8l-30.8,51.9l7,7.9z';
const PERSONA_I =
  'M223.2 49.5a24.9 24.9 0 1 1 0 49.8a24.9 24.9 0 1 1 0-49.8zM196.8,146.8h-23.4l0.9,-5.1c1.7,-9.6 6.4,-17.7 14.3,-24.4c7.8,-6.7 16.6,-10.1 26.4,-10.1c10.7,0 19.3,3.9 25.7,11.8c6.4,7.7 8.6,16.9 6.8,27.4l-0.1,0.4h-23.4l-10.5,59.7h-27.2z';
const GLYPH = `${LETTER_A}${PERSONA_I}`;

/** Brand colours, for the few places that cannot read the CSS tokens. */
export const BRAND = {
  ink: '#1d2340',
  paper: '#ffffff',
  revBlue: '#cfe0f5',
  revPink: '#f7d3dd',
  revYellow: '#f6eca8',
} as const;

/** "ctors", drawn with the same stroke as the glyph. */
const CTORS =
  'M449.4,135.7c2.2,-12.5 8.4,-23.2 18.7,-31.9c10.3,-8.8 21.9,-13.2 34.6,-13.2c13.6,0 24.5,5 32.6,14.9c8.1,9.8 10.9,21.5 8.6,35l-3.7,21c-2.2,12.5 -8.4,23.2 -18.7,31.9c-10.3,8.8 -21.9,13.2 -34.6,13.2c-13.6,0 -24.5,-5 -32.6,-14.9c-8.1,-9.8 -10.9,-21.5 -8.6,-35zM713.7,90.5l-4.7,26.8h-42.2c-2.9,0 -5.7,1.1 -8.3,3.4c-2.7,2.3 -4.3,4.9 -4.8,7.8c-0.4,2.1 0,3.8 1,4.9c0.9,1.1 2.3,1.7 4.3,1.7h15.6c10.3,0 18.6,3.8 24.9,11.4c6.2,7.5 8.4,16.4 6.6,26.6c-1.6,9.3 -6.2,17.2 -13.8,23.6c-7.6,6.5 -16.1,9.7 -25.6,9.7h-49.6l4.7,-26.8h44.9c2.9,0 5.7,-1.1 8.3,-3.4c2.7,-2.3 4.3,-4.9 4.8,-7.8c0.4,-2.1 0.1,-3.8 -0.9,-4.9c-1,-1.1 -2.4,-1.7 -4.3,-1.7h-15.6c-10.4,0 -18.7,-3.8 -25,-11.4c-6.2,-7.5 -8.4,-16.4 -6.6,-26.6c1.7,-9.3 6.3,-17.2 13.8,-23.6c7.6,-6.5 16.1,-9.7 25.6,-9.7zM340.1,127.6c0.4,-2.3 -0.5,-4.3 -2.5,-6.1c-3.2,-2.9 -7.8,-4.3 -13.9,-4.3c-6.1,0 -11.9,2.3 -17.2,6.8c-5.4,4.6 -8.6,10 -9.7,16.3l-3.7,21c-1,5.4 0,9.8 2.9,13.3c2.8,3.4 6.8,5.1 12,5.1c6.7,0 12.7,-1.8 18,-5.4c4.4,-3 6.9,-6.2 7.5,-9.6l26.4,4.6c-2,10.9 -8.3,20 -19,27.2c-9.8,6.6 -20.8,9.9 -32.9,9.9c-13.6,0 -24.5,-5 -32.7,-14.9c-8.1,-9.8 -10.9,-21.5 -8.6,-35l3.7,-21c2.2,-12.5 8.4,-23.2 18.7,-31.9c10.3,-8.8 21.9,-13.2 34.5,-13.2c12.8,0 23.3,3.7 31.7,11c4.4,3.9 7.6,8.4 9.5,13.6c2.1,5.5 2.6,11.3 1.5,17.2zM420.2,206.5c-11.6,0 -20.9,-4.3 -27.9,-12.8c-6.9,-8.4 -9.3,-18.3 -7.3,-29.7l8.2,-46.7h-16.3l4.6,-26.8h16.4l5.3,-30.1h27.2l-5.3,30.1h24.6l-4.6,26.8h-24.7l-9.1,51.4c-0.6,3.3 0,6 1.7,8.1c1.6,2 4,2.9 7.2,2.9h13.8l-4.7,26.8zM604,90.5v0c0.4,0 0.7,0 1.2,0h21.6l-4.7,26.8h-16.9c-5.1,0 -9.9,1.9 -14.4,5.7c-4.5,3.8 -7.2,8.3 -8.1,13.6v0l-12.3,69.9h-27.2l20.4,-116zM475.7,140.4l-3.7,21c-1,5.4 0,9.8 2.9,13.3c2.9,3.4 6.9,5.1 12,5.1c6.2,0 11.9,-2.3 17.2,-6.8c5.4,-4.6 8.7,-10 9.8,-16.3l3.7,-21c1,-5.4 0,-9.8 -2.9,-13.3c-2.9,-3.4 -6.9,-5.1 -12,-5.1c-6.2,0 -11.9,2.3 -17.2,6.8c-5.4,4.6 -8.7,10 -9.8,16.3z';

/** The lockup (the glyph completed to the full name); its height comes from the page's CSS. */
export const lockupSvg = (): string =>
  `<svg class="lockup" viewBox="0 14 719 228" fill="currentColor" role="img" aria-label="Aictors"><path fill-rule="evenodd" d="${GLYPH}"></path><path d="${CTORS}"></path></svg>`;

/** The icon's navy desk and revision pages, back to front, cropped to the tile. */
const PAGES = [
  [BRAND.ink, 'M256,105h-20l-14,-35h-222l0,-14c0,-30.9 25.1,-56 56,-56h144c30.9,0 56,25.1 56,56z'],
  [BRAND.revYellow, 'M138.5,40.3l117.5,25v134.8c0,30.9 -25.1,56 -56,56l-107.4,0z'],
  [
    BRAND.revPink,
    'M13.3,19.7l236.4,16.5l-14.5,207.3c-9.6,7.8 -21.9,12.4 -35.2,12.4h-144c-30.9,0 -56,-25.1 -56,-56v-144c0,-13.8 5,-26.5 13.3,-36.3z',
  ],
  [
    BRAND.revBlue,
    'M0,54.7l222,-15.5l14.2,203.5c-9.8,8.3 -22.4,13.3 -36.3,13.3h-144c-30.9,0 -56,-25.1 -56,-56v-144c0,-0.4 0,-0.8 0,-1.3z',
  ],
] as const;

/** The app icon, for a tab's favicon. */
export const iconSvg = (): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${PAGES.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('')}<path fill="${BRAND.ink}" fill-rule="evenodd" transform="rotate(-4 128 128) translate(12 40) scale(0.8)" d="${GLYPH}"/></svg>`;
