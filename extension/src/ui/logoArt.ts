/**
 * The knotted-tote logo on a 1024 canvas. The geometry is a copy of
 * `kriko-mobile-app/src/assets/logoArt.ts`; keep the two the same.
 */

export const LOGO_BLUE = '#2350DC';
export const LOGO_RIM = '#FFFFFF';
export const LOGO_INSIDE = '#DCE5FF';

export function bagPath(inset: number): string {
  const i = inset;
  return `M${190 + i} ${208 + i} L${834 - i} ${208 + i} L${780 - i * 0.4} 512 L${834 - i} ${816 - i} L${190 + i} ${816 - i} L${244 + i * 0.4} 512Z`;
}

export const BAG_RIM = { inset: 0, stroke: 36 };
export const BAG_HOLE = { inset: 58, stroke: 24 };

export const K_TRANSFORM = 'translate(54 89) scale(0.92)';
export const K_WIDTH = 66;
export const K_GAP = 36;

export const K_STROKES = [
  'M150 560 C250 600 340 560 405 500 C485 425 560 330 560 245 C560 185 532 160 500 160',
  'M500 160 C450 160 420 215 408 300 C396 390 392 520 400 760',
  'M402 700 C432 596 502 470 594 470 C650 470 674 514 660 554 C644 600 600 632 556 636 C500 642 462 614 470 578',
  'M470 578 C478 540 542 538 580 592 C612 638 632 728 694 750 C748 770 806 728 846 684',
] as const;

export const K_CROSSINGS = [
  { stroke: 0, cx: 427, cy: 549, r: 78 },
  { stroke: 3, cx: 604, cy: 661, r: 70 },
] as const;

export const K_ENDS = [
  [192, 604],
  [514, 236],
  [422, 788],
  [832, 718],
] as const;
export const K_END_R = 18;

/** The app tile as an SVG string, for surfaces outside React and for the icon renderer. */
export function tileSvg(size: number, id = 'kt'): string {
  const stroke = (d: string, color: string, width: number) =>
    `<path d="${d}" transform="${K_TRANSFORM}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const bag = [[BAG_RIM, LOGO_RIM], [BAG_HOLE, LOGO_INSIDE]] as const;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024" aria-hidden="true">`,
    '<defs>',
    ...K_CROSSINGS.map((c, i) => `<clipPath id="${id}x${i}"><circle cx="${c.cx}" cy="${c.cy}" r="${c.r}"/></clipPath>`),
    '</defs>',
    `<rect width="1024" height="1024" rx="224" fill="${LOGO_BLUE}"/>`,
    ...bag.map(([part, color]) => `<path d="${bagPath(part.inset)}" fill="${color}" stroke="${color}" stroke-width="${part.stroke}" stroke-linejoin="round"/>`),
    ...K_STROKES.map((d) => stroke(d, LOGO_BLUE, K_WIDTH)),
    ...K_CROSSINGS.map((c, i) => `<g clip-path="url(#${id}x${i})">${stroke(K_STROKES[c.stroke], LOGO_INSIDE, K_WIDTH + K_GAP)}</g>${stroke(K_STROKES[c.stroke], LOGO_BLUE, K_WIDTH)}`),
    ...K_ENDS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${K_END_R}" fill="${LOGO_INSIDE}"/>`),
    '</svg>',
  ].join('');
}
