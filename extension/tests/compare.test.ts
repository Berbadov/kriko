import { describe, expect, it } from 'vitest';

import { compareWindowPlan } from '../src/compare/window';

const AREA = { left: 0, top: 0, width: 1920, height: 1080 };

describe('compare window plan', () => {
  it('starts at the panel width and ends wide, anchored to the right edge', () => {
    const plan = compareWindowPlan({ panelWidth: 380, workArea: AREA, targetWidth: 980, top: 80 });
    expect(plan.start.width).toBe(380);
    expect(plan.start.left).toBe(1920 - 380);
    expect(plan.end.width).toBe(980);
    expect(plan.end.left).toBe(1920 - 980);
    expect(plan.end.top).toBe(80);
  });

  it('steps monotonically and lands exactly on the end bounds', () => {
    const plan = compareWindowPlan({ panelWidth: 380, workArea: AREA, targetWidth: 980 });
    expect(plan.steps.length).toBe(8);
    expect(plan.durationMs).toBe(280);
    for (let index = 1; index < plan.steps.length; index += 1) {
      expect(plan.steps[index].width).toBeGreaterThanOrEqual(plan.steps[index - 1].width);
      expect(plan.steps[index].left).toBe(1920 - plan.steps[index].width);
    }
    expect(plan.steps.at(-1)).toEqual(plan.end);
  });

  it('never grows past the work area on a small screen', () => {
    const plan = compareWindowPlan({ panelWidth: 400, workArea: { left: 0, top: 0, width: 800, height: 700 }, targetWidth: 1200 });
    expect(plan.end.width).toBeLessThanOrEqual(800 - 48);
    expect(plan.start.height).toBeLessThanOrEqual(700);
    expect(plan.start.left).toBeGreaterThanOrEqual(0);
  });

  it('clamps a panel width below its minimum', () => {
    expect(compareWindowPlan({ panelWidth: 100, workArea: AREA }).start.width).toBe(280);
  });
});
