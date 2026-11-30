import { browser } from 'wxt/browser';
import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

const HOST_ID = 'kriko-hover-host';
const COMMAND_KEY = 'kriko.hoverCommand.v1';
const RECT_KEY = 'kriko.hoverRect.v2';
const BUBBLE_KEY = 'kriko.hoverBubble.v2';

const MIN_W = 320;
const MIN_H = 420;
const MARGIN = 8;
const SNAP = 18;
const BUBBLE = 46;

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const site = () => `${location.hostname || 'local'}:${window.innerWidth}x${window.innerHeight}`;

function clamp(rect: Rect): Rect {
  const width = Math.max(MIN_W, Math.min(rect.width, window.innerWidth - MARGIN * 2));
  const height = Math.max(MIN_H, Math.min(rect.height, window.innerHeight - MARGIN * 2));
  return {
    width,
    height,
    left: Math.max(MARGIN, Math.min(rect.left, window.innerWidth - width - MARGIN)),
    top: Math.max(MARGIN, Math.min(rect.top, window.innerHeight - height - MARGIN)),
  };
}

function defaultRect(): Rect {
  const width = Math.min(400, window.innerWidth - 24);
  const height = Math.min(640, window.innerHeight - 24);
  let bottom = 16;
  // Keep clear of a consent/cookie bar pinned to the bottom.
  const candidates = Array.from(document.querySelectorAll<HTMLElement>(
    '[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[aria-label*="consent" i]',
  ));
  for (const element of candidates) {
    const style = getComputedStyle(element);
    if (style.position !== 'fixed' && style.position !== 'sticky') continue;
    const box = element.getBoundingClientRect();
    if (box.height < 24 || box.width < 120 || box.top < window.innerHeight * 0.45) continue;
    if (box.top < window.innerHeight) bottom = Math.max(bottom, window.innerHeight - box.top + 12);
  }
  return clamp({ width, height, left: window.innerWidth - width - 16, top: window.innerHeight - height - bottom });
}

async function readRect(key: string): Promise<Rect | undefined> {
  try {
    const value = (await browser.storage.local.get(key))[key] as Rect | undefined;
    if (value && [value.left, value.top, value.width, value.height].every(Number.isFinite)) return value;
  } catch {
    // The first open has nothing stored.
  }
  return undefined;
}

function saveRect(key: string, rect: Rect): void {
  void browser.storage.local.set({ [key]: rect }).catch(() => undefined);
}

/** Snap the panel to an edge or a corner while the pointer is close to it. */
function magnet(rect: Rect): { rect: Rect; snapped: boolean } {
  let { left, top } = rect;
  let snapped = false;
  const { width, height } = rect;
  if (Math.abs(left - MARGIN) <= SNAP) { left = MARGIN; snapped = true; }
  if (Math.abs(window.innerWidth - (left + width) - MARGIN) <= SNAP) {
    left = window.innerWidth - width - MARGIN;
    snapped = true;
  }
  if (Math.abs(top - MARGIN) <= SNAP) { top = MARGIN; snapped = true; }
  if (Math.abs(window.innerHeight - (top + height) - MARGIN) <= SNAP) {
    top = window.innerHeight - height - MARGIN;
    snapped = true;
  }
  return { rect: clamp({ ...rect, left, top }), snapped };
}

function shadowStyle(): string {
  return `
    :host { all: initial; }
    .host { position: fixed; z-index: 2147483647; }
    .frame {
      position: relative; width: 100%; height: 100%;
      border: 1px solid var(--kriko-edge, rgba(31,30,26,.16));
      border-radius: 16px; overflow: hidden; background: transparent;
      box-shadow: 0 30px 80px -30px rgba(0,0,0,.5), 0 2px 8px rgba(0,0,0,.14);
    }
    iframe { width: 100%; height: 100%; border: 0; background: transparent; color-scheme: light dark; }
    .rz { position: absolute; z-index: 2; touch-action: none; }
    .rz.n { left: 10px; right: 10px; top: -3px; height: 8px; cursor: ns-resize; }
    .rz.s { left: 10px; right: 10px; bottom: -3px; height: 8px; cursor: ns-resize; }
    .rz.e { top: 10px; bottom: 10px; right: -3px; width: 8px; cursor: ew-resize; }
    .rz.w { top: 10px; bottom: 10px; left: -3px; width: 8px; cursor: ew-resize; }
    .rz.ne { right: -4px; top: -4px; width: 14px; height: 14px; cursor: nesw-resize; }
    .rz.nw { left: -4px; top: -4px; width: 14px; height: 14px; cursor: nwse-resize; }
    .rz.se { right: -4px; bottom: -4px; width: 14px; height: 14px; cursor: nwse-resize; }
    .rz.sw { left: -4px; bottom: -4px; width: 14px; height: 14px; cursor: nesw-resize; }
    .bubble {
      position: fixed; width: ${BUBBLE}px; height: ${BUBBLE}px; border-radius: 14px;
      border: 0; padding: 0; overflow: hidden; display: block; cursor: grab;
      background: transparent; touch-action: none;
      box-shadow: 0 12px 28px -12px rgba(0,0,0,.55);
    }
    .bubble svg { display: block; width: ${BUBBLE}px; height: ${BUBBLE}px; pointer-events: none; }
    .bubble:focus-visible { outline: 2px solid #FFC27A; outline-offset: 2px; }
    .bubble:active { cursor: grabbing; }
    .hidden { display: none !important; }
    .animating { transition: width 260ms cubic-bezier(.2,.8,.2,1), height 220ms cubic-bezier(.2,.8,.2,1), left 260ms cubic-bezier(.2,.8,.2,1), top 220ms cubic-bezier(.2,.8,.2,1); }
    @media (prefers-reduced-motion: no-preference) {
      .frame { animation: in 180ms cubic-bezier(.2,.8,.2,1) both; }
      @keyframes in { from { opacity: 0; transform: translateY(10px) scale(.985); } to { opacity: 1; transform: none; } }
    }
  `;
}

const LOGO = '<svg viewBox="0 0 1024 1024" width="' + BUBBLE + '" height="' + BUBBLE + '"><rect width="1024" height="1024" rx="224" fill="#0B1020"/><g transform="translate(192 288) scale(16)"><path d="M0 0L8 0L8 9L14 0L23 0L13.667 14L23 28L14 28L8 19L8 28L0 28Z" fill="#FFFFFF"/><path d="M30 8h6v2h-6ZM28 10h2v2h-2ZM36 10h2v2h-2ZM28 12h2v2h-2ZM36 12h2v2h-2ZM26 14h14v2h-14ZM26 16h2v2h-2ZM30 16h6v2h-6ZM38 16h2v2h-2ZM26 18h14v2h-14ZM26 20h14v2h-14ZM26 22h14v2h-14ZM26 24h14v2h-14ZM26 26h14v2h-14Z" fill="#6E96C8"/></g></svg>';

async function mount(): Promise<void> {
  if (document.getElementById(HOST_ID)) {
    const host = document.getElementById(HOST_ID)!;
    const frame = host.shadowRoot?.querySelector<HTMLElement>('.frame');
    const bubble = host.shadowRoot?.querySelector<HTMLElement>('.bubble');
    frame?.classList.remove('hidden');
    bubble?.classList.add('hidden');
    host.shadowRoot?.querySelector<HTMLIFrameElement>('iframe')?.focus();
    return;
  }

  const previousFocus = document.activeElement as HTMLElement | null;
  const rectKey = `${RECT_KEY}:${site()}`;
  const bubbleKey = `${BUBBLE_KEY}:${site()}`;
  const rect = clamp((await readRect(rectKey)) ?? defaultRect());
  let base = rect;
  let compact = false;
  let hostDragging = false;

  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = shadowStyle();

  const wrap = document.createElement('div');
  wrap.className = 'host';

  const frame = document.createElement('div');
  frame.className = 'frame';
  const iframe = document.createElement('iframe');
  iframe.src = browser.runtime.getURL('/panel.html?surface=hover');
  iframe.title = 'Kriko';
  iframe.setAttribute('allow', 'clipboard-write; clipboard-read');
  frame.append(iframe);
  for (const direction of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    const handle = document.createElement('div');
    handle.className = `rz ${direction}`;
    handle.setAttribute('aria-hidden', 'true');
    handle.addEventListener('pointerdown', (event) => startResize(event, direction));
    frame.append(handle);
  }

  const storedSettings = await browser.storage.local.get('kriko.settings.v1').catch(() => ({})) as Record<string, { language?: unknown }>;
  const tr = storedSettings?.['kriko.settings.v1']?.language === 'tr';

  const bubble = document.createElement('button');
  bubble.className = 'bubble hidden';
  bubble.type = 'button';
  bubble.setAttribute('aria-label', tr ? 'Kriko panelini aç' : 'Open Kriko panel');
  bubble.innerHTML = LOGO;

  wrap.append(frame, bubble);
  shadow.append(style, wrap);
  document.documentElement.append(host);

  const apply = (next: Rect) => {
    wrap.style.left = `${next.left}px`;
    wrap.style.top = `${next.top}px`;
    wrap.style.width = `${next.width}px`;
    wrap.style.height = `${next.height}px`;
  };
  apply(rect);
  // The host has no theme of its own; the page's scheme gives the border and
  // shadow a sane default until the panel's own frame paints over it.
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  style.textContent += `\n.host { --kriko-edge: ${dark ? 'rgba(242,240,234,.16)' : 'rgba(31,30,26,.16)'}; }`;

  const measure = (): Rect => {
    const box = wrap.getBoundingClientRect();
    return { left: box.left, top: box.top, width: box.width, height: box.height };
  };

  const startResize = (event: PointerEvent, direction: string) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = measure();
    iframe.style.pointerEvents = 'none';
    const move = (next: PointerEvent) => {
      const dx = next.clientX - startX;
      const dy = next.clientY - startY;
      let { left, top, width, height } = start;
      if (direction.includes('e')) width = start.width + dx;
      if (direction.includes('s')) height = start.height + dy;
      if (direction.includes('w')) { width = start.width - dx; left = start.left + dx; }
      if (direction.includes('n')) { height = start.height - dy; top = start.top + dy; }
      const minimumW = Math.max(MIN_W, 0);
      const minimumH = Math.max(MIN_H, 0);
      if (width < minimumW) { if (direction.includes('w')) left -= minimumW - width; width = minimumW; }
      if (height < minimumH) { if (direction.includes('n')) top -= minimumH - height; height = minimumH; }
      apply(clamp({ left, top, width, height }));
    };
    const end = () => {
      iframe.style.pointerEvents = '';
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      const final = measure();
      base = final;
      compact = false;
      saveRect(rectKey, final);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  let cleanup = () => {};
  const close = () => {
    cleanup();
    host.remove();
    previousFocus?.focus?.();
  };

  let stopDrag: (() => void) | undefined;
  const beginDrag = (originX: number, originY: number) => {
    if (hostDragging || frame.classList.contains('hidden')) return;
    const start = measure();
    hostDragging = true;
    wrap.classList.remove('animating');
    iframe.style.pointerEvents = 'none';
    const move = (event: PointerEvent) => {
      if (event.buttons === 0) {
        end();
        return;
      }
      const { rect: next } = magnet({
        ...start,
        left: start.left + (event.screenX - originX),
        top: start.top + (event.screenY - originY),
      });
      apply(next);
    };
    const end = () => {
      iframe.style.pointerEvents = '';
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
      hostDragging = false;
      stopDrag = undefined;
      const final = measure();
      base = final;
      saveRect(rectKey, final);
    };
    stopDrag = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
  };

  const showBubble = (at?: { left: number; top: number }) => {
    frame.classList.add('hidden');
    bubble.classList.remove('hidden');
    const box = measure();
    const left = at?.left ?? Math.max(MARGIN, Math.min(box.left + box.width - BUBBLE - 10, window.innerWidth - BUBBLE - MARGIN));
    const top = at?.top ?? Math.max(MARGIN, Math.min(box.top + box.height - BUBBLE - 10, window.innerHeight - BUBBLE - MARGIN));
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    saveRect(bubbleKey, { left, top, width: BUBBLE, height: BUBBLE });
    bubble.focus();
  };

  const restore = () => {
    bubble.classList.add('hidden');
    frame.classList.remove('hidden');
    // Grow out of the bubble's spot, then land on the remembered panel rect.
    const bubbleRect = bubble.getBoundingClientRect();
    wrap.classList.add('animating');
    apply(clamp({ ...base, left: Math.min(base.left, bubbleRect.left), top: Math.min(base.top, bubbleRect.top) }));
    window.setTimeout(() => {
      apply(clamp(base));
    }, 30);
    window.setTimeout(() => wrap.classList.remove('animating'), 320);
    iframe.focus();
  };

  bubble.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = { left: bubble.getBoundingClientRect().left, top: bubble.getBoundingClientRect().top };
    let moved = false;
    const move = (next: PointerEvent) => {
      const dx = next.clientX - startX;
      const dy = next.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      const left = Math.max(MARGIN, Math.min(start.left + dx, window.innerWidth - BUBBLE - MARGIN));
      const top = Math.max(MARGIN, Math.min(start.top + dy, window.innerHeight - BUBBLE - MARGIN));
      bubble.style.left = `${left}px`;
      bubble.style.top = `${top}px`;
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      const box = bubble.getBoundingClientRect();
      saveRect(bubbleKey, { left: box.left, top: box.top, width: BUBBLE, height: BUBBLE });
      if (!moved) restore();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });

  const setWide = (wide: boolean) => {
    const target = wide
      ? { ...measure(), width: Math.min(1100, Math.round(window.innerWidth * 0.9)) }
      : { ...base };
    const next = clamp(target);
    wrap.classList.add('animating');
    apply(next);
    window.setTimeout(() => wrap.classList.remove('animating'), 320);
  };

  const toggleCompact = () => {
    compact = !compact;
    const from = measure();
    const next = compact
      ? { ...from, height: Math.min(430, window.innerHeight - 16) }
      : { ...base };
    wrap.classList.add('animating');
    apply(clamp(next));
    window.setTimeout(() => {
      wrap.classList.remove('animating');
      if (!compact) base = clamp(base);
    }, 240);
  };

  const minimize = () => showBubble();
  const collapseToZero = () => close();

  const onResize = () => {
    apply(clamp(measure()));
    base = clamp(base);
    saveRect(rectKey, measure());
  };
  window.addEventListener('resize', onResize);

  const onMessage = (event: MessageEvent) => {
    if (event.source !== iframe.contentWindow) return;
    const data = event.data as { kriko?: string; dx?: number; dy?: number } | null;
    const type = data?.kriko;
    if (type === 'close') close();
    else if (type === 'minimize') minimize();
    else if (type === 'compact') toggleCompact();
    else if (type === 'width') setWide(Boolean(data?.dx));
    else if (type === 'dragstart') beginDrag(data?.dx ?? 0, data?.dy ?? 0);
    else if (type === 'dragend') stopDrag?.();
    else if (type === 'drag' && !hostDragging) {
      const box = measure();
      const { rect: next, snapped } = magnet({
        ...box,
        left: box.left + (data?.dx ?? 0),
        top: box.top + (data?.dy ?? 0),
      });
      wrap.classList.toggle('animating', snapped && !iframe.matches(':active'));
      apply(next);
      base = next;
      saveRect(rectKey, next);
      window.setTimeout(() => wrap.classList.remove('animating'), 140);
    }
  };
  window.addEventListener('message', onMessage);

  // The whole top 8 px of the frame is a fallback drag strip; the in-panel
  // header and its visible grip do the same job through postMessage.
  const strip = document.createElement('div');
  strip.style.cssText = 'position:absolute;left:10px;right:10px;top:0;height:6px;cursor:grab;';
  strip.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    beginDrag(event.screenX, event.screenY);
  });
  frame.append(strip);

  iframe.addEventListener('load', () => iframe.focus());

  host.addEventListener('kriko-close', collapseToZero);
  host.addEventListener('kriko-restore', restore);
  // A removed host leaves no listeners behind.
  const observer = new MutationObserver(() => {
    if (document.getElementById(HOST_ID)) return;
    cleanup();
  });
  cleanup = () => {
    stopDrag?.();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('message', onMessage);
    observer.disconnect();
  };
  observer.observe(document.documentElement, { childList: true });
}

export default defineUnlistedScript(async () => {
  try {
    // The background sets the command AFTER injecting this file, so the first
    // run must wait for it briefly instead of reading (and clearing) it too
    // early; afterwards the key is consumed as before.
    let mode = 'toggle';
    for (let attempt = 0; attempt < 20; attempt++) {
      const command = await browser.storage.local.get(COMMAND_KEY).catch(() => ({})) as Record<string, unknown> | undefined;
      if (command?.[COMMAND_KEY]) {
        mode = command[COMMAND_KEY] === 'open' ? 'open' : 'toggle';
        void browser.storage.local.remove(COMMAND_KEY).catch(() => undefined);
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    if (document.getElementById(HOST_ID) && mode === 'toggle') {
      const existing = document.getElementById(HOST_ID);
      const hidden = existing?.shadowRoot?.querySelector('.frame')?.classList.contains('hidden');
      existing?.dispatchEvent(new CustomEvent(hidden ? 'kriko-restore' : 'kriko-close'));
      return;
    }
    await mount();
  } catch (error) {
    console.error('[kriko] hover panel failed', error);
  }
});
