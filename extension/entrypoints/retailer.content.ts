import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';

import { extractPageSnapshot } from '../src/page/read';
import { readProduct, type PageProduct } from '../src/page/product';
import {
  hostOf,
  kGate,
  markKButton,
  mountKButtons,
  type KPlanItem,
  type KWatcher,
} from '../src/page/kbutton';
import { hostPatterns, isRetailerHost, RETAILER_HOSTS } from '../src/page/retailer-hosts';
import { loadSettings } from '../src/storage/settings';
import { rememberProduct, rememberedKeys } from '../src/storage/remembered';
import type { RuntimeMessage } from '../src/lib/messaging';

const HOST_ID = 'kriko-nudge-host';

let reload: (() => void) | null = null;
let watchers: KWatcher[] = [];

function pill(product: PageProduct, language: 'en' | 'tr'): HTMLElement {
  const tr = language === 'tr';
  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    .wrap {
      position: fixed; right: 18px; bottom: 18px; z-index: 2147483647;
      font-family: Figtree, ui-sans-serif, system-ui, sans-serif;
      display: flex; align-items: center; gap: 8px;
      padding: 5px 7px 5px 6px; border-radius: 999px;
      background: #1A1915; color: #F4F3EE;
      border: 1px solid rgba(255,255,255,.14);
      box-shadow: 0 14px 34px -14px rgba(0,0,0,.55), 0 2px 5px rgba(0,0,0,.18);
      max-width: calc(100vw - 36px);
    }
    .tile {
      width: 25px; height: 25px; flex: none; border-radius: 6px;
      display: block; overflow: hidden;
    }
    .tile svg { display: block; width: 25px; height: 25px; }
    .label { font: 600 12.5px/1 Figtree, sans-serif; white-space: nowrap; }
    button { font: inherit; cursor: pointer; border-radius: 999px; }
    .go { background: transparent; color: #F4F3EE; border: 0; padding: 4px 0; }
    .go:focus-visible, .close:focus-visible { outline: 2px solid #FFC27A; outline-offset: 2px; }
    .close { background: transparent; border: 0; color: #BDBBB4; font-size: 15px; line-height: 1; padding: 3px 5px; }
    .close:hover { color: #F4F3EE; }
    @media (prefers-reduced-motion: no-preference) {
      .wrap { animation: in 180ms ease-out both; }
      @keyframes in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    }
  `;
  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  wrap.setAttribute('role', 'complementary');
  wrap.setAttribute('aria-label', 'Kriko');
  wrap.setAttribute('title', product.title.slice(0, 120));
  const tile = document.createElement('span');
  tile.className = 'tile';
  tile.setAttribute('aria-hidden', 'true');
  tile.innerHTML = `<svg viewBox="0 0 1024 1024" width="25" height="25"><rect width="1024" height="1024" rx="224" fill="#0B1020"/><g transform="translate(192 288) scale(16)"><path d="M0 0L8 0L8 9L14 0L23 0L13.667 14L23 28L14 28L8 19L8 28L0 28Z" fill="#FFFFFF"/><path d="M30 8h6v2h-6ZM28 10h2v2h-2ZM36 10h2v2h-2ZM28 12h2v2h-2ZM36 12h2v2h-2ZM26 14h14v2h-14ZM26 16h2v2h-2ZM30 16h6v2h-6ZM38 16h2v2h-2ZM26 18h14v2h-14ZM26 20h14v2h-14ZM26 22h14v2h-14ZM26 24h14v2h-14ZM26 26h14v2h-14Z" fill="#6E96C8"/></g></svg>`;
  const go = document.createElement('button');
  go.className = 'go';
  go.type = 'button';
  go.textContent = tr ? 'Kriko ile kontrol et' : 'Check with Kriko';
  go.addEventListener('click', () => {
    void browser.runtime.sendMessage({ type: 'nudge:open' } satisfies RuntimeMessage);
  });
  const close = document.createElement('button');
  close.className = 'close';
  close.type = 'button';
  close.setAttribute('aria-label', tr ? 'Bu sitede Kriko önerisini kapat' : 'Dismiss Kriko on this site');
  close.textContent = '×';
  close.addEventListener('click', () => {
    host.remove();
    void browser.runtime.sendMessage({ type: 'nudge:dismiss', host: hostOf(location.href) } satisfies RuntimeMessage);
  });
  wrap.append(tile, go, close);
  shadow.append(style, wrap);
  return host;
}

async function detect(isValid: () => boolean): Promise<void> {
  if (!isValid()) return;
  const host = hostOf(location.href);
  if (!host) return;
  document.getElementById(HOST_ID)?.remove();
  const settings = await loadSettings();
  if (!settings.nudge.global || (!isRetailerHost(host) && !settings.nudge.anySite) || settings.nudge.sitesOff.includes(host)) {
    await browser.runtime.sendMessage({ type: 'nudge:detected', product: null, url: location.href } satisfies RuntimeMessage);
    return;
  }
  const product = readProduct(extractPageSnapshot());
  await browser.runtime.sendMessage({ type: 'nudge:detected', product, url: location.href } satisfies RuntimeMessage);
  if (product && !document.getElementById(HOST_ID)) document.documentElement.append(pill(product, settings.language));
}

const K_CSS = `
  button[data-saved] { background: #0B1020; border-color: #0B1020; }
  button[data-saved] rect { fill: #6E96C8; }
  button[data-saved] path { fill: #0B1020; }
  button[data-saved] path + path { fill: #FFFFFF; }
`;

function clearK(): void {
  for (const watcher of watchers) watcher.stop();
  watchers = [];
}

async function mountK(isValid: () => boolean): Promise<void> {
  if (!isValid()) return;
  clearK();
  const host = hostOf(location.href);
  if (!host) return;
  const settings = await loadSettings();
  if (kGate(settings.nudge, host, isRetailerHost(host)) !== 'on') return;
  const remembered = await rememberedKeys();
  const remember = (product: KPlanItem) => rememberProduct({
    key: product.key,
    title: product.title,
    url: product.url,
    host: product.host || host,
    price: product.price,
    currency: product.currency,
    brand: product.brand,
  });
  const open = (product: KPlanItem) => {
    void browser.runtime.sendMessage({ type: 'k:open', product } satisfies RuntimeMessage).catch(() => undefined);
  };
  const watcher = mountKButtons({
    host,
    language: settings.language,
    remembered,
    remember,
    isAllowed: () => isValid() && kGate(settings.nudge, host, isRetailerHost(host)) === 'on',
    onPress: open,
    css: K_CSS,
  });
  watchers = [watcher];
}

browser.runtime.onMessage.addListener((raw) => {
  const message = raw as RuntimeMessage;
  if (message?.type === 'k:remembered') reload?.();
  if (message?.type === 'k:open' && message.product.key) {
    for (const host of Array.from(document.querySelectorAll<HTMLElement>('[data-kriko-k]')).filter((node) => node.dataset.krikoK === message.product.key)) {
      markKButton(host, true);
    }
  }
  return undefined;
});

export default defineContentScript({
  matches: hostPatterns(RETAILER_HOSTS),
  runAt: 'document_idle',
  main(ctx) {
    if (document.documentElement.dataset.krikoNudge) return;
    document.documentElement.dataset.krikoNudge = '1';
    reload = () => void mountK(() => ctx.isValid).catch(() => undefined);
    const run = () => void detect(() => ctx.isValid).catch(() => undefined);
    const runK = () => reload?.();
    const start = () => {
      setTimeout(run, 500);
      setTimeout(runK, 520);
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    ctx.addEventListener(window, 'wxt:locationchange', () => {
      clearK();
      setTimeout(run, 600);
      setTimeout(runK, 620);
    });
  },
});
