import { useCallback, useEffect, useMemo, useState } from 'react';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface TooltipPlacement {
  left: number;
  top: number;
  width: number;
  above: boolean;
  arrow: number;
}

export type Edge = 'left' | 'center' | 'right';

const EDGE = 6;
const GAP = 8;

/**
 * Where one bubble sits for its anchor, in viewport pixels: centred on the
 * anchor, then pinned to the panel's left or right edge for the first or last
 * button of a row when centring would overflow it, so a label wider than the
 * panel still fits. A bubble never passes the panel's side edges; near the
 * bottom it flips above the anchor, and if even that does not fit it moves up
 * until it does. `arrow` is the tail's position from the bubble's left edge so
 * it keeps pointing at the anchor.
 */
export function tooltipPlacement(box: Box, size: Size, bounds: Bounds, edge = EDGE, gap = GAP, align: Edge = 'center'): TooltipPlacement {
  const minX = bounds.left + edge;
  const maxX = Math.max(minX, bounds.right - edge);
  const width = Math.max(1, Math.min(size.width, maxX - minX));
  const middle = box.left + box.width / 2;
  const wanted = middle - width / 2;
  const pinned = align === 'left' ? wanted < minX : align === 'right' ? wanted + width > maxX : false;
  const left = pinned ? (align === 'left' ? minX : maxX - width) : Math.min(Math.max(wanted, minX), maxX - width);
  const arrow = Math.min(Math.max(middle - left, 12), width - 12);
  const below = box.top + box.height + gap;
  const range = Math.max(bounds.top, bounds.bottom - edge);
  const roomAbove = box.top - gap - size.height - bounds.top;
  const roomBelow = range - size.height - below;
  const above = below + size.height > range && roomAbove > 0 && (roomBelow < 0 || roomAbove >= roomBelow);
  const top = above ? box.top - gap - size.height : Math.max(bounds.top, Math.min(below, range - size.height));
  return { left: Math.round(left), top: Math.round(top), width: Math.floor(width), above, arrow: Math.round(arrow) };
}

/**
 * Keeps every `.tip` inside the panel. One bubble is drawn in a fixed layer the
 * panel cannot clip, placed on pointer enter, focus and scroll, pinned to the
 * panel's edge when a first or last button's label would overflow, and flipped
 * above the anchor near the panel's bottom. The root is a callback ref, so the
 * listeners attach after the panel commits.
 */
export function useTooltips() {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!root) return;
    const layer = document.createElement('div');
    layer.className = 'tip-layer';
    layer.setAttribute('aria-hidden', 'true');
    root.append(layer);
    let shown: HTMLSpanElement | null = null;
    let anchor: HTMLElement | null = null;
    const bounds = () => {
      const box = root.getBoundingClientRect();
      return { left: Math.max(0, box.left), right: Math.min(window.innerWidth, box.right), top: Math.max(0, box.top), bottom: Math.min(window.innerHeight, box.bottom) };
    };
    const hide = () => {
      shown?.remove();
      shown = null;
      anchor = null;
    };
    const edgeOf = (tip: HTMLElement): Edge => {
      const row = tip.parentElement;
      const siblings = row ? Array.from(row.children).filter((node) => node.classList.contains('tip')) : [tip];
      return siblings.length < 2 ? 'center' : siblings[0] === tip ? 'left' : siblings[siblings.length - 1] === tip ? 'right' : 'center';
    };
    const show = (next: HTMLElement) => {
      const label = next.dataset.tip;
      if (!label) return;
      if (anchor !== next) hide();
      anchor = next;
      shown?.remove();
      shown = document.createElement('span');
      shown.className = 'tip-bubble';
      shown.setAttribute('role', 'tooltip');
      shown.textContent = label;
      layer.append(shown);
      const area = bounds();
      const box = next.getBoundingClientRect();
      const layout = tooltipPlacement(box, { width: shown.offsetWidth + 2, height: shown.offsetHeight }, area, undefined, undefined, edgeOf(next));
      shown.style.left = `${layout.left}px`;
      shown.style.top = `${layout.top}px`;
      shown.style.maxWidth = `${layout.width}px`;
      shown.style.setProperty('--tip-arrow', `${layout.arrow}px`);
      shown.dataset.above = String(layout.above);
    };
    const tipOf = (node: EventTarget | null) => {
      const tip = node instanceof Element ? node.closest<HTMLElement>('.tip') : null;
      return tip && root.contains(tip) ? tip : null;
    };
    const onEnter = (event: Event) => {
      const tip = tipOf(event.target);
      if (tip) show(tip);
    };
    const onLeave = (event: Event) => {
      const tip = tipOf(event.target);
      if (tip !== anchor) return;
      const related = event instanceof MouseEvent ? event.relatedTarget : null;
      if (related instanceof Node && anchor?.contains(related)) return;
      hide();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focused = document.activeElement;
      if (focused && anchor === focused && !focused.matches(':focus-visible')) hide();
    };
    const refresh = () => {
      if (!anchor) return;
      if (!anchor.isConnected) {
        hide();
        return;
      }
      show(anchor);
    };
    root.addEventListener('pointerover', onEnter, true);
    root.addEventListener('focusin', onEnter, true);
    root.addEventListener('pointerout', onLeave, true);
    root.addEventListener('focusout', onLeave, true);
    root.addEventListener('pointerdown', hide, true);
    root.addEventListener('click', hide, true);
    root.addEventListener('scroll', refresh, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', refresh);
    return () => {
      hide();
      layer.remove();
      root.removeEventListener('pointerover', onEnter, true);
      root.removeEventListener('focusin', onEnter, true);
      root.removeEventListener('pointerout', onLeave, true);
      root.removeEventListener('focusout', onLeave, true);
      root.removeEventListener('pointerdown', hide, true);
      root.removeEventListener('click', hide, true);
      root.removeEventListener('scroll', refresh, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', refresh);
    };
  }, [root]);
  const ref = useCallback((node: HTMLDivElement | null) => setRoot(node), []);
  return useMemo(() => ({ ref }), [ref]);
}

