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
import { tileSvg } from '../src/ui/logoArt';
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
      position: fixed; right: 18px; bottom: 18px; z-index: 2147483646;
      font-family: Figtree, ui-sans-serif, system-ui, sans-serif;
      display: flex; align-items: center; gap: 8px;
      padding: 5px 8px 5px 5px; border-radius: 999px;
      background: #18181B; color: #F4F4F5;
      border: 1px solid rgba(255,255,255,.14);
      box-shadow: 0 14px 34px -14px rgba(0,0,0,.55), 0 2px 5px rgba(0,0,0,.18);
      max-width: calc(100vw - 36px);
    }
    .tile {
      width: 26px; height: 26px; flex: none; border-radius: 7px;
      display: block; overflow: hidden;
    }
    .tile svg { display: block; width: 26px; height: 26px; }
    .label { font: 700 13px/1 Figtree, sans-serif; white-space: nowrap; }
    button { font: inherit; cursor: pointer; border-radius: 999px; }
    .go { background: transparent; color: #F4F4F5; border: 0; padding: 4px 2px; font-size: 13px; font-weight: 700; white-space: nowrap; }
    .go:focus-visible, .close:focus-visible { outline: 2px solid #FFC27A; outline-offset: 2px; }
    .close { background: transparent; border: 0; color: #B6B8BD; font-size: 15px; line-height: 1; padding: 3px 5px; }
    .close:hover { color: #F4F4F5; }
    @media (prefers-reduced-motion: no-preference) {
      .wrap { animation: in 420ms cubic-bezier(.2,.8,.2,1) both; }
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
  tile.innerHTML = tileSvg(26, 'kp');
  const go = document.createElement('button');
  go.className = 'go';
  go.type = 'button';
  go.textContent = tr ? 'Kriko ile kontrol et' : 'Check with Kriko';
  go.addEventListener('click', () => {
    host.remove();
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
  if (!isValid()) return;
  if (!settings.nudge.global || (!isRetailerHost(host) && !settings.nudge.anySite) || settings.nudge.sitesOff.includes(host)) {
    await browser.runtime.sendMessage({ type: 'nudge:detected', product: null, url: location.href } satisfies RuntimeMessage);
    return;
  }
  const product = readProduct(extractPageSnapshot());
  await browser.runtime.sendMessage({ type: 'nudge:detected', product, url: location.href } satisfies RuntimeMessage);
  if (product && isValid() && !document.getElementById(HOST_ID)) document.documentElement.append(pill(product, settings.language));
}

const K_CSS = `
  button[data-saved] svg { box-shadow: 0 0 0 2px #FFFFFF, 0 0 0 3.5px #2350DC; }
`;

let mountGen = 0;

function clearK(): void {
  mountGen += 1;
  for (const watcher of watchers) watcher.stop();
  watchers = [];
}

async function mountK(isValid: () => boolean): Promise<void> {
  if (!isValid()) return;
  clearK();
  const gen = mountGen;
  const host = hostOf(location.href);
  if (!host) return;
  const settings = await loadSettings();
  if (gen !== mountGen || !isValid()) return;
  if (kGate(settings.nudge, host, isRetailerHost(host)) !== 'on') return;
  const remembered = await rememberedKeys();
  if (gen !== mountGen || !isValid()) return;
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
    isAllowed: () => isValid() && gen === mountGen && kGate(settings.nudge, host, isRetailerHost(host)) === 'on',
    onPress: open,
    css: K_CSS,
  });
  watchers = [watcher];
}

export default defineContentScript({
  matches: hostPatterns(RETAILER_HOSTS),
  runAt: 'document_idle',
  main(ctx) {
    if (document.documentElement.dataset.krikoNudge) return;
    document.documentElement.dataset.krikoNudge = '1';
    const onMessage = (raw: unknown) => {
      const message = raw as RuntimeMessage;
      if (message?.type === 'k:remembered') reload?.();
      if (message?.type === 'k:open' && message.product.key) {
        for (const host of Array.from(document.querySelectorAll<HTMLElement>('[data-kriko-k]')).filter((node) => node.dataset.krikoK === message.product.key)) {
          markKButton(host, true);
        }
      }
      return undefined;
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => {
      browser.runtime.onMessage.removeListener(onMessage);
      clearK();
      reload = null;
      delete document.documentElement.dataset.krikoNudge;
    });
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
