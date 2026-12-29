// The Aictors marks and surface, inlined so nothing loads from the network.
// docs/brand.md is the source for their use. The mark is a symmetrical A whose
// negative space is a person: the counter is the head and the gap between the
// legs is the shoulders. The lockup sets the name beside it, as outlines, so it
// looks the same on every system. Both take one ink: graphite on light grounds,
// white on graphite. The icon is the white mark on a graphite square. Do not
// redraw them, tint them or change their proportions.

const MARK =
  'M104 24H152L240 232H198L170 166H86L58 232H16zM128 86a25 25 0 1 0 0 50a25 25 0 1 0 0-50z';

/** The brand's inks, for the few places that cannot read the CSS tokens. */
export const BRAND = {
  graphite: '#151615',
  white: '#f4f5f4',
} as const;

/** "Aictors", outlined from Funnel Display Regular (SIL Open Font License 1.1). */
const NAME =
  'M341.0 232L312 232L401.1 24.0L433.7 24.0L522.6 232L493.0 232L466.3 169.9L367.5 169.9L341.0 232ZM416.8 51.7L377.0 144.7L457.3 144.7L418.1 51.7L416.8 51.7ZM569.0 232L540.3 232L540.3 77.9L569.0 77.9L569.0 232ZM554.7 56.9L554.7 56.9Q547.5 56.9 542.3 51.7Q537.2 46.6 537.2 39.4L537.2 39.4Q537.2 32.2 542.3 27.1Q547.5 21.9 554.7 21.9L554.7 21.9Q561.9 21.9 567.0 27.1Q572.1 32.2 572.1 39.4L572.1 39.4Q572.1 46.6 567.0 51.7Q561.9 56.9 554.7 56.9ZM674.8 235.1L674.8 235.1Q651.5 235.1 634.0 225.2Q616.6 215.3 606.9 197.3Q597.3 179.4 597.3 155.0L597.3 155.0Q597.3 130.6 606.8 112.6Q616.3 94.6 633.8 84.7Q651.2 74.8 674.8 74.8L674.8 74.8Q703.1 74.8 722.0 88.8Q740.8 102.8 746.7 129.0L746.7 129.0L717.7 129.0Q713.4 114.1 702.7 107.1Q692.0 100.0 674.8 100.0L674.8 100.0Q652.0 100.0 639.0 114.4Q626.1 128.8 626.1 155.0L626.1 155.0Q626.1 180.9 639.0 195.4Q652.0 209.9 674.8 209.9L674.8 209.9Q710.5 209.9 718.8 178.3L718.8 178.3L747.8 178.3Q742.1 205.8 723.1 220.4Q704.1 235.1 674.8 235.1ZM852.3 232L805.3 232Q793.0 232 786.2 225.7Q779.4 219.4 779.4 206.8L779.4 206.8L779.4 100.0L750.6 100.0L750.6 77.9L779.6 77.9L779.6 31.7L807.9 31.7L807.9 77.9L848.2 77.9L848.2 100.0L808.1 100.0L808.1 209.4L852.3 209.4L852.3 232ZM943.4 235.1L943.4 235.1Q919.6 235.1 901.7 225.2Q883.9 215.3 874.1 197.3Q864.4 179.4 864.4 155.0L864.4 155.0Q864.4 130.6 874.1 112.6Q883.9 94.6 901.7 84.7Q919.6 74.8 943.4 74.8L943.4 74.8Q968.1 74.8 985.7 84.6Q1003.3 94.4 1012.9 112.3Q1022.5 130.3 1022.5 155.0L1022.5 155.0Q1022.5 179.4 1012.9 197.5Q1003.3 215.6 985.6 225.3Q967.8 235.1 943.4 235.1ZM943.4 209.9L943.4 209.9Q967.3 209.9 980.6 195.4Q993.8 180.9 993.8 155.0L993.8 155.0Q993.8 128.8 980.6 114.4Q967.3 100.0 943.4 100.0L943.4 100.0Q919.8 100.0 906.5 114.5Q893.1 129.0 893.1 155.0L893.1 155.0Q893.1 180.9 906.5 195.4Q919.8 209.9 943.4 209.9ZM1087.2 232L1058.7 232L1058.7 107.7L1043.9 107.7L1043.9 77.9L1074.7 77.9L1074.7 106.7L1085.5 106.7Q1091.9 92.6 1105.4 84.6Q1118.8 76.6 1137.1 76.6L1137.1 76.6L1149.6 76.6L1149.6 101.3L1135.5 101.3Q1112.4 101.3 1099.8 114.9Q1087.2 128.5 1087.2 151.6L1087.2 151.6L1087.2 232ZM1225.1 235.1L1225.1 235.1Q1193.0 235.1 1174.6 221.7Q1156.1 208.4 1154.3 184.5L1154.3 184.5L1182.8 184.5Q1184.6 198.6 1195.1 205.3Q1205.6 212.0 1226.2 212.0L1226.2 212.0Q1262.1 212.0 1262.1 189.4L1262.1 189.4Q1262.1 180.1 1256.6 175.1Q1251.1 170.1 1238.0 167.8L1238.0 167.8L1204.3 161.6Q1161.5 153.7 1161.5 120.8L1161.5 120.8Q1161.5 99.5 1177.6 87.2Q1193.8 74.8 1221.8 74.8L1221.8 74.8Q1250.8 74.8 1267.9 87.4Q1285.0 100.0 1287.3 122.9L1287.3 122.9L1259.3 122.9Q1256.7 110.0 1247.4 103.9Q1238.0 97.7 1221.0 97.7L1221.0 97.7Q1205.4 97.7 1196.8 103.1Q1188.2 108.5 1188.2 118.8L1188.2 118.8Q1188.2 126.7 1193.7 131.2Q1199.2 135.7 1211.5 138.0L1211.5 138.0L1245.2 144.4Q1267.8 148.5 1278.3 159.1Q1288.8 169.6 1288.8 187.3L1288.8 187.3Q1288.8 209.9 1272.4 222.5Q1256.0 235.1 1225.1 235.1Z';

/** The lockup (the mark and the name); its height comes from the page's CSS. */
export const lockupSvg = (): string =>
  `<svg class="lockup" viewBox="16 0 1273 256" fill="currentColor" role="img" aria-label="Aictors"><path fill-rule="evenodd" d="${MARK}"></path><path d="${NAME}"></path></svg>`;

/** The app icon, for a tab's favicon. */
export const iconSvg = (): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><path fill="${BRAND.graphite}" d="M0 0H256V256H0z"/><path fill="${BRAND.white}" fill-rule="evenodd" transform="translate(43.5 43.5) scale(0.66)" d="${MARK}"/></svg>`;

// Steel: one sheet folded along curves that leave a single tip, bottom left.
// Each fold runs from shade to sheen in seven flat tones.
const STEEL = {
  width: 1600,
  height: 700,
  growth: 1.19,
  tones: [0.5, 0.26, 0.08, -0.35, -0.85, -0.55, -0.15],
} as const;

/** The brand's one texture. Crop it, never stretch it; text sits on the left. */
export const steelSvg = (): string => {
  const { width: w, height: h, growth, tones } = STEEL;
  const bands = tones.map(() => '');
  for (let k = 16; k < 26000; k *= growth) {
    const y = (t: number) => Math.round(h - k * growth ** t);
    tones.forEach((_, i) => {
      const from = y(i / tones.length);
      const to = y((i + 1.15) / tones.length);
      bands[i] += `M0 ${h}Q${w / 2} ${h} ${w} ${from}V${to}Q${w / 2} ${h} 0 ${h}`;
    });
  }
  const folds = tones.map((tone, i) => {
    const [fill, strength] = tone > 0 ? ['#2c302f', '--shade'] : ['#fff', '--sheen'];
    return `<path fill="${fill}" style="opacity:calc(${Math.abs(tone)}*var(${strength}))" d="${bands[i]}"/>`;
  });
  const sheet = `M0 0H${w}V${h}H0z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="steel" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><style>.steel{--sheet:#d5d8d7;--sheen:1;--shade:1}@media(prefers-color-scheme:dark){.steel{--sheet:#151615;--sheen:.22;--shade:1.4}}</style><defs><linearGradient id="steel-fade"><stop stop-color="var(--sheet)"/><stop offset=".3" stop-color="var(--sheet)" stop-opacity=".82"/><stop offset=".85" stop-color="var(--sheet)" stop-opacity="0"/></linearGradient></defs><path fill="var(--sheet)" d="${sheet}"/>${folds.join('')}<path fill="url(#steel-fade)" d="${sheet}"/></svg>`;
};
