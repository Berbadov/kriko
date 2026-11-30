import { describe, expect, it } from 'vitest';

import { tooltipPlacement } from '../src/ui/useTooltips';

const panel = { left: 0, right: 400, top: 0, bottom: 800 };
const size = { width: 120, height: 32 };
const box = (left: number, top: number, width = 40, height = 40) => ({ left, top, width, height });
const inside = (layout: { left: number; top: number; width: number }, width: number, bounds = panel) =>
  layout.width <= width && layout.left >= bounds.left && layout.left + layout.width <= bounds.right && layout.top >= bounds.top && layout.top + size.height <= bounds.bottom;

describe('tooltip placement inside the panel', () => {
  it('centres a label on a button with room on both sides', () => {
    const layout = tooltipPlacement(box(180, 300), size, panel);
    expect(layout.left).toBe(140);
    expect(layout.arrow).toBe(60);
    expect(layout.above).toBe(false);
  });

  it('keeps the first button of a row inside the left edge', () => {
    const layout = tooltipPlacement(box(10, 300), size, panel, undefined, undefined, 'left');
    expect(layout.left).toBe(6);
    expect(layout.left + layout.width).toBe(126);
    expect(layout.arrow).toBe(24);
    expect(inside(layout, size.width)).toBe(true);
  });

  it('keeps the last button of a row inside the right edge', () => {
    const layout = tooltipPlacement(box(350, 300), size, panel, undefined, undefined, 'right');
    expect(layout.left + layout.width).toBe(394);
    expect(layout.arrow).toBe(layout.width - 24);
    expect(inside(layout, size.width)).toBe(true);
  });

  it('stays centred when an edge-aligned label already fits', () => {
    const layout = tooltipPlacement(box(270, 300), size, panel, undefined, undefined, 'right');
    expect(layout.left).toBe(230);
    expect(layout.arrow).toBe(60);
  });

  it('fits a label wider than a 320 px panel to the panel width', () => {
    const narrow = { left: 0, right: 320, top: 0, bottom: 700 };
    const layout = tooltipPlacement(box(12, 300), { width: 400, height: 44 }, narrow);
    expect(layout.left).toBe(6);
    expect(layout.width).toBe(308);
    expect(inside(layout, 308, narrow)).toBe(true);
  });

  it('shifts a bubble into a panel that does not start at the viewport edge', () => {
    const offset = { left: 640, right: 1040, top: 60, bottom: 860 };
    const layout = tooltipPlacement(box(650, 300), size, offset);
    expect(layout.left).toBe(646);
    expect(inside(layout, size.width, offset)).toBe(true);
  });

  it('flips above a button when the bottom of the panel is close', () => {
    const layout = tooltipPlacement(box(180, 744), size, panel);
    expect(layout.above).toBe(true);
    expect(layout.top).toBe(704);
    expect(inside(layout, size.width)).toBe(true);
  });

  it('stays below and inside a panel that is shorter than one label', () => {
    const short = { left: 0, right: 400, top: 0, bottom: 60 };
    const layout = tooltipPlacement(box(180, 10), size, short);
    expect(layout.above).toBe(false);
    expect(layout.top).toBe(22);
    expect(layout.top + size.height).toBeLessThanOrEqual(short.bottom);
  });

  it('keeps the arrow on the bubble for every button in a row of three', () => {
    const row = [box(16, 300), box(68, 300), box(120, 300)];
    row.forEach((button) => {
      const layout = tooltipPlacement(button, { width: 220, height: 32 }, { left: 0, right: 320, top: 0, bottom: 700 });
      const middle = button.left + button.width / 2 - layout.left;
      expect(layout.arrow).toBeCloseTo(Math.min(Math.max(middle, 12), layout.width - 12), 5);
      expect(layout.arrow).toBeGreaterThanOrEqual(0);
      expect(layout.arrow).toBeLessThanOrEqual(layout.width);
    });
  });
});
