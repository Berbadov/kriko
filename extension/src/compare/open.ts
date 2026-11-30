import { compareWindowPlan, type WindowBounds } from './window';

const STORE = 'kriko.compare.v1';

export async function openCompare(
  payload: unknown,
  panelWidth: number,
  top?: number,
  workAreaInput?: WindowBounds,
): Promise<void> {
  await browser.storage.local.set({ [STORE]: payload });
  const workArea: WindowBounds = workAreaInput ?? { left: 0, top: 0, width: 1440, height: 900 };
  const plan = compareWindowPlan({ panelWidth, workArea, top });
  const created = await browser.windows.create({
    url: browser.runtime.getURL('/compare.html'),
    type: 'popup',
    focused: true,
    ...plan.start,
  });
  if (!created?.id) return;
  const id = created.id;
  void animateWindow(id, plan.steps, plan.intervalMs);
}

async function animateWindow(id: number, steps: WindowBounds[], intervalMs: number): Promise<void> {
  for (const step of steps) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    try {
      await browser.windows.update(id, step);
    } catch {
      return;
    }
  }
}

export async function comparePayload(): Promise<unknown> {
  const stored = await browser.storage.local.get(STORE);
  return stored[STORE] ?? null;
}
