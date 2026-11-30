export interface WindowBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CompareWindowPlan {
  start: WindowBounds;
  end: WindowBounds;
  steps: WindowBounds[];
  intervalMs: number;
  durationMs: number;
}

const STEPS = 8;
const DURATION_MS = 280;

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

export function compareWindowPlan(input: {
  panelWidth: number;
  workArea: WindowBounds;
  targetWidth?: number;
  top?: number;
}): CompareWindowPlan {
  const area = input.workArea;
  const panelWidth = Math.round(Math.max(280, Math.min(input.panelWidth, area.width)));
  const targetWidth = Math.round(
    Math.max(panelWidth + 80, Math.min(input.targetWidth ?? 980, area.width - 48)),
  );
  const height = Math.round(Math.max(420, area.height - 80));
  const top = Math.round(Math.max(area.top, Math.min(input.top ?? area.top + 40, area.top + area.height - height)));
  const right = area.left + area.width;
  const start: WindowBounds = {
    left: Math.round(right - panelWidth),
    top,
    width: panelWidth,
    height,
  };
  const end: WindowBounds = {
    left: Math.round(right - targetWidth),
    top,
    width: targetWidth,
    height,
  };
  const steps: WindowBounds[] = [];
  for (let index = 1; index <= STEPS; index += 1) {
    const t = easeOutCubic(index / STEPS);
    const width = Math.round(start.width + (end.width - start.width) * t);
    steps.push({
      left: Math.round(right - width),
      top,
      width,
      height,
    });
  }
  steps[steps.length - 1] = end;
  return {
    start,
    end,
    steps,
    intervalMs: Math.round(DURATION_MS / STEPS),
    durationMs: DURATION_MS,
  };
}
