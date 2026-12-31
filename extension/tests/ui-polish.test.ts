import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountKButtons } from '../src/page/kbutton';
import { AgentActivity } from '../src/ui/AgentActivity';
import { parseComparePrice } from '../src/ui/CompareView';
import { PageCard } from '../src/ui/PageCard';
import { preferredPageRead } from '../src/ui/pageRead';
import { PrioritiesView } from '../src/ui/PrioritiesView';
import { ShopLink } from '../src/ui/ShopLink';
import { TabBar } from '../src/ui/TabBar';
import { useTooltips } from '../src/ui/useTooltips';
import { VisualCardBlock } from '../src/ui/VisualCards';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(node: ReturnType<typeof createElement>): HTMLDivElement {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root!.render(node);
  });
  return host;
}

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  host?.remove();
  host = null;
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('UI polish behaviors', () => {
  it('parses locale-formatted compare prices', () => {
    expect(parseComparePrice('12.999 TL')).toBe(12999);
    expect(parseComparePrice('$1,299.99')).toBe(1299.99);
    expect(parseComparePrice('1.499,50 TRY')).toBe(1499.5);
    expect(parseComparePrice('€399')).toBe(399);
    expect(parseComparePrice('42,50')).toBe(42.5);
    expect(parseComparePrice('1,299')).toBe(1299);
    expect(parseComparePrice('')).toBeNull();
  });

  it('allows ambient page read updates when product is unpinned', () => {
    const first = {
      product: { title: 'Old', url: 'https://shop.example/old', host: 'shop.example', brand: '', model: '', price: '', currency: '', imageUrl: '', inStock: null, specs: [], detectedBy: 'jsonld' as const },
      url: 'https://shop.example/old',
      title: 'Old',
    };
    const next = {
      product: { title: 'New', url: 'https://shop.example/new', host: 'shop.example', brand: '', model: '', price: '', currency: '', imageUrl: '', inStock: null, specs: [], detectedBy: 'jsonld' as const },
      url: 'https://shop.example/new',
      title: 'New',
    };
    expect(preferredPageRead(first, next, true)).toBe(first);
    expect(preferredPageRead(first, next, false)).toBe(next);
  });

  it('keeps K button unfilled and clears aria-busy when remember() fails', async () => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({ '@type': 'Product', name: 'Test Kettle', url: 'https://shop.example/kettle' });
    document.head.append(script);
    const main = document.createElement('main');
    main.innerHTML = '<h1>Test Kettle</h1>';
    document.body.append(main);

    const remember = vi.fn(async () => {
      throw new Error('storage failed');
    });
    const watcher = mountKButtons({
      host: 'shop.example',
      language: 'en',
      remembered: new Set(),
      remember,
      css: '.k { margin-left: 9px; }',
    });
    try {
      const kHost = document.querySelector<HTMLElement>('[data-kriko-k]')!;
      expect(kHost.shadowRoot?.querySelector('style')?.textContent).toContain('margin-left: 9px;');
      const button = kHost.shadowRoot!.querySelector<HTMLButtonElement>('.k')!;
      button.click();
      await vi.waitFor(() => expect(remember).toHaveBeenCalledTimes(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(button.getAttribute('aria-pressed')).toBe('false');
      expect(button.getAttribute('aria-busy')).toBeNull();
    } finally {
      watcher.stop();
    }
  });

  it('moves TabBar selection and focus with ArrowRight and ArrowLeft', () => {
    const onSelect = vi.fn();
    const container = mount(createElement(TabBar, { active: 'chat', language: 'en', compareCount: 0, onSelect }));
    const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    tabs[0].focus();
    act(() => {
      tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(onSelect).toHaveBeenCalledWith('prices');
    expect(document.activeElement).toBe(tabs[1]);
    act(() => {
      tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(onSelect).toHaveBeenCalledWith('chat');
    expect(document.activeElement).toBe(tabs[0]);
  });

  it('exposes descriptive priority level aria-labels in EN and TR', () => {
    const enContainer = mount(createElement(PrioritiesView, { language: 'en' }));
    const enButtons = Array.from(enContainer.querySelectorAll<HTMLButtonElement>('.segmented button'));
    expect(enButtons.some((btn) => btn.getAttribute('aria-label')?.endsWith(': Off'))).toBe(true);
    expect(enButtons.some((btn) => btn.getAttribute('aria-label')?.endsWith(': Normal'))).toBe(true);
    expect(enButtons.some((btn) => btn.getAttribute('aria-label')?.endsWith(': High'))).toBe(true);
    act(() => root!.unmount());
    root = null;
    host?.remove();

    const trContainer = mount(createElement(PrioritiesView, { language: 'tr' }));
    const trButtons = Array.from(trContainer.querySelectorAll<HTMLButtonElement>('.segmented button'));
    expect(trButtons.some((btn) => btn.getAttribute('aria-label')?.endsWith(': Kapalı'))).toBe(true);
    expect(trButtons.some((btn) => btn.getAttribute('aria-label')?.endsWith(': Yüksek'))).toBe(true);
  });

  it('keeps aria-live off the ticking elapsed clock and singularizes 1 step', () => {
    const live = mount(createElement(AgentActivity, { steps: [], running: true, answering: false, since: Date.now(), tr: false }));
    const elapsed = live.querySelector('.agent-elapsed');
    expect(elapsed?.getAttribute('aria-hidden')).toBe('true');
    expect(elapsed?.closest('[aria-live]')).toBeNull();
    expect(live.querySelector('.agent-live-action')?.getAttribute('aria-live')).toBe('polite');
    act(() => root!.unmount());
    root = null;
    host?.remove();

    const done = mount(createElement(AgentActivity, {
      steps: [{ id: '1', kind: 'search', text: 'Checking notes', at: Date.now() }],
      running: false,
      answering: false,
      since: Date.now(),
      tr: false,
    }));
    expect(done.querySelector('.agent-summary-label')?.textContent).toBe('1 step');
  });

  it('exposes verdict score to screen readers and drops non-http(s) links in VisualCards, ShopLink, and PageCard', () => {
    const vc = mount(createElement(VisualCardBlock, {
      visual: { type: 'verdict', level: 'caution', title: 'Mixed', line: 'Read carefully', score: 62 },
      sources: [],
      tr: false,
    }));
    const score = vc.querySelector('.vc-gauge-score');
    expect(score?.closest('[aria-hidden="true"]')).toBeNull();
    expect(score?.getAttribute('aria-label')).toContain('62');
    act(() => root!.unmount());
    root = null;
    host?.remove();

    const sl = mount(createElement(ShopLink, { url: 'javascript:alert(1)', children: 'Open' }));
    expect(sl.querySelector('a')).toBeNull();
    expect(sl.textContent).toBe('Open');
    act(() => root!.unmount());
    root = null;
    host?.remove();

    const pc = mount(createElement(PageCard, {
      product: { title: 'No URL Product', url: '', host: 'shop.example', brand: '', model: '', price: '', currency: '', imageUrl: '', inStock: null, specs: [], detectedBy: 'jsonld' },
      tr: false,
      tracking: false,
      compared: false,
      onCheck: () => undefined,
      onTrack: () => undefined,
      onCompare: () => undefined,
    }));
    expect(pc.querySelector('a.page-card-name')).toBeNull();
    expect(pc.querySelector('span.page-card-name')?.textContent).toBe('No URL Product');
  });

  it('keeps tooltips open when moving into an anchor child and hides on pointerdown or detached anchor', () => {
    function Harness() {
      const tips = useTooltips();
      return createElement('div', { ref: tips.ref }, createElement('button', { className: 'tip', 'data-tip': 'Help' }, createElement('span', { className: 'inner' }, '?')));
    }
    const container = mount(createElement(Harness));
    const btn = container.querySelector<HTMLButtonElement>('.tip')!;
    const inner = container.querySelector<HTMLSpanElement>('.inner')!;
    act(() => { btn.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
    expect(container.querySelector('.tip-bubble')?.textContent).toBe('Help');
    act(() => { btn.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: inner })); });
    expect(container.querySelector('.tip-bubble')).not.toBeNull();
    act(() => { btn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
    expect(container.querySelector('.tip-bubble')).toBeNull();

    act(() => { btn.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
    expect(container.querySelector('.tip-bubble')).not.toBeNull();
    btn.remove();
    act(() => { container.firstElementChild!.dispatchEvent(new Event('scroll', { bubbles: true })); });
    expect(container.querySelector('.tip-bubble')).toBeNull();
  });

  it('keeps critical CSS invariants in app.css', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'ui', 'app.css'), 'utf8');
    expect(css).toContain('[hidden] { display: none !important; }');
    expect(css).toContain('bottom: calc(100% + 4px); top: auto;');
    expect(css).toContain('.app[data-transparency=\'glass\']');
    expect(css).toContain('animation-iteration-count: 1 !important;');
    expect(css).toContain('.vc-skel-line { animation: none !important; }');
    expect(css).toContain('.quota-stack');
    expect(css).toContain('.quota-label');
    expect(css).toContain('.catalog-row:hover');
    expect(css).toContain('.compare-cell.is-best');
    expect(css).toContain('.upgrade-card .button { white-space: normal;');
  });
});
