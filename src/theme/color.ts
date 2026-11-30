/** Small colour helpers shared by the tokens and the glass layer. */

const HEX = /^#([0-9a-f]{6})$/i;
const RGBA = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)$/i;

/**
 * The same hue at another opacity, for fades and shadows.
 *
 * A `#rrggbb` colour takes `alpha` as given. An `rgb()` / `rgba()` colour (the
 * palette's `plate` and `glass` are translucent) keeps its own opacity and
 * `alpha` scales it, so fading a translucent surface still ends fully clear.
 * Anything else comes back unchanged.
 */
export function withAlpha(color: string, alpha: number): string {
  const hex = HEX.exec(color);
  if (hex) {
    const value = parseInt(hex[1], 16);
    return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
  }
  const rgba = RGBA.exec(color);
  if (rgba) {
    const base = rgba[4] === undefined ? 1 : Number(rgba[4]);
    return `rgba(${rgba[1]}, ${rgba[2]}, ${rgba[3]}, ${Math.round(base * alpha * 1000) / 1000})`;
  }
  return color;
}

/**
 * What a translucent colour looks like once it is laid over an opaque one, as
 * `#rrggbb`. Used where a contrast has to be proven: a glass card is only as
 * readable as the page it happens to be over, so the checker composites the
 * two and measures that.
 */
export function compositeOver(fill: string, backdrop: string): string {
  const fg = channels(fill);
  const bg = channels(backdrop);
  if (!fg || !bg) return fill;
  const alpha = fg[3];
  const mixed = [0, 1, 2].map((index) =>
    Math.round(fg[index] * alpha + bg[index] * (1 - alpha)),
  );
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/** `[r, g, b, a]` for a hex or `rgb()`/`rgba()` colour; null for anything else. */
function channels(color: string): [number, number, number, number] | null {
  const hex = HEX.exec(color);
  if (hex) {
    const value = parseInt(hex[1], 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255, 1];
  }
  const rgba = RGBA.exec(color);
  if (rgba) {
    return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), rgba[4] === undefined ? 1 : Number(rgba[4])];
  }
  return null;
}
