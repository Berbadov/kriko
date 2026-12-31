import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

import { answerAgentMessage, installAgentHandlers, type BackgroundApis } from '../src/agents/background';
import { openCompare } from '../src/compare/open';
import { loadMagnetAccount, signedOut } from '../src/account/magnet';
import { createSession, loadSession } from '../src/engine-bridge/session';
import { extractPageSnapshot } from '../src/page/read';
import { isRestrictedUrl } from '../src/page/restricted';
import { readProduct, type RawPageSnapshot } from '../src/page/product';
import { hostOf } from '../src/page/kbutton';
import { checkDueWatches } from '../src/prices/check';
import { loadSettings, normalizeSettings } from '../src/storage/settings';
import { rememberProduct } from '../src/storage/remembered';
import type { RuntimeMessage } from '../src/lib/messaging';

const PENDING_KEY = 'kriko.pending.v1';
const ALARM = 'kriko-price-check';
const ANY_ID = 'kriko-any-site';
const CONTEXT_ID = 'kriko-check';
const FEEDBACK_URL = 'https://kriko.cc/feedback/';
const HOSTNAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

function agentApis(): BackgroundApis {
  return browser as unknown as BackgroundApis;
}

/**
 * Chrome and Edge quietly open the side panel on a toolbar click when the
 * extension declares one. The toolbar click must reach `action.onClicked` so
 * the floating panel is what opens; the side panel is a fallback only.
 */
async function pinActionToHover(): Promise<void> {
  const sidePanel = (browser as unknown as {
    sidePanel?: { setPanelBehavior?: (options: { openPanelOnActionClick: boolean }) => Promise<void> };
  }).sidePanel;
  try {
    await sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: false });
  } catch {
    // Firefox has no such API; the sidebar is opened explicitly instead.
  }
}

function syncUninstallUrl(): void {
  try {
    const version = browser.runtime.getManifest().version;
    void browser.runtime.setUninstallURL(`${FEEDBACK_URL}?from=extension-uninstall&v=${version}`).catch(() => undefined);
  } catch {
    // setUninstallURL can be missing while the worker starts up; the next start retries.
  }
}

/**
 * The first run opens the panel's own page in a normal tab: sidePanel.open
 * needs a user gesture, which an install never has. Updates open nothing.
 */
async function openFirstRun(): Promise<void> {
  try {
    await browser.tabs.create({ url: browser.runtime.getURL('/sidepanel.html') });
  } catch {
    // The reader can still open Kriko from the toolbar.
  }
}

async function activeTab() {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  return tabs[0] ?? null;
}

let cachedSurface: 'hover' | 'sidepanel' = 'hover';

export async function openPanel(tabId?: number, mode: 'open' | 'toggle' = 'toggle'): Promise<void> {
  const id = tabId ?? (await activeTab())?.id;
  const settings = await loadSettings();
  cachedSurface = settings.surface;
  if (settings.surface === 'hover' && id !== undefined) {
    try {
      await browser.scripting.executeScript({ target: { tabId: id }, files: ['/hover-panel.js'] });
      // The unlisted script reads the command once, right after it runs, so the
      // key must be set after injection and never left stale behind a failed one.
      await browser.storage.local.set({ 'kriko.hoverCommand.v1': mode });
      return;
    } catch {
      // chrome://, the Web Store and the PDF viewer refuse injection; the side panel is the fallback.
      await browser.storage.local.remove('kriko.hoverCommand.v1').catch(() => undefined);
    }
  }
  if (browser.sidePanel?.open && id !== undefined) {
    try {
      await browser.sidePanel.open({ tabId: id });
      return;
    } catch {
      // Edge has no sidebar experience here; fall through to a popup window.
    }
  }
  try {
    const sidebar = (browser as unknown as { sidebarAction?: { open(): Promise<void> } }).sidebarAction;
    if (sidebar) {
      await sidebar.open();
      return;
    }
    const panelUrl = browser.runtime.getURL('/panel.html?surface=sidepanel');
    await browser.windows.create({ url: panelUrl, type: 'popup', width: 430, height: 760 });
  } catch {
    // Every surface refused; the reader can still open Kriko from the toolbar.
  }
}

async function setBadge(tabId: number | undefined, text: string): Promise<void> {
  if (tabId === undefined) return;
  try {
    await browser.action.setBadgeText({ tabId, text });
    if (text) await browser.action.setBadgeBackgroundColor({ tabId, color: '#B45309' });
  } catch {
    // The tab closed before the badge was drawn.
  }
}

async function pending(question: string): Promise<void> {
  await browser.storage.local.set({ [PENDING_KEY]: { question, at: Date.now() } });
  await openPanel(undefined, 'open');
}

/**
 * A press on the K: the product is in the reader's memory, the panel opens, and
 * the question names that exact product instead of whichever page is in front.
 */
async function openRemembered(tabId: number | undefined, product: Extract<RuntimeMessage, { type: 'k:open' }>['product']): Promise<void> {
  await rememberProduct({
    key: product.key,
    title: product.title,
    url: product.url,
    host: product.host,
    price: product.price,
    currency: product.currency,
    brand: product.brand,
  });
  const settings = await loadSettings();
  const tr = settings.language === 'tr';
  const question = tr
    ? `${product.title} alınır mı? Bilinen sorunları neler?`
    : `Should I buy the ${product.title}? What is known to go wrong?`;
  await browser.storage.local.set({ [PENDING_KEY]: { question, product, at: Date.now() } });
  if (tabId !== undefined) {
    void browser.tabs.sendMessage(tabId, { type: 'k:open', product: { key: product.key } }).catch(() => undefined);
  }
  await openPanel(tabId, 'open');
}

export async function syncAnySite(): Promise<void> {
  try {
    const settings = await loadSettings();
    const granted = await browser.permissions.contains({ origins: ['https://*/*'] });
    const want = granted && settings.nudge.anySite;
    const scripts = await browser.scripting.getRegisteredContentScripts();
    const registered = scripts.some((script) => script.id === ANY_ID);
    if (want && !registered) {
      await browser.scripting.registerContentScripts([{
        id: ANY_ID,
        matches: ['https://*/*'],
        js: ['content-scripts/retailer.js'],
        runAt: 'document_idle',
      }]);
    } else if (!want && registered) {
      await browser.scripting.unregisterContentScripts({ ids: [ANY_ID] });
    }
  } catch {
    // The scripting API can be gone while the extension reloads; the next trigger retries.
  }
}

async function readPage(includeShot: boolean, senderTabId?: number) {
  const tab = senderTabId !== undefined
    ? await browser.tabs.get(senderTabId).catch(() => activeTab())
    : await activeTab();
  if (!tab?.id) return { product: null, url: '', title: '', error: 'No active tab.' };
  try {
    const [injection] = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractPageSnapshot,
    });
    const snapshot = injection?.result as RawPageSnapshot | undefined;
    if (!snapshot) return { product: null, url: '', title: '', error: 'The page could not be read.' };
    const product = readProduct(snapshot);
    let shot: string | undefined;
    if (includeShot && tab.windowId !== undefined) {
      try {
        shot = await browser.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 70 });
      } catch {
        shot = undefined;
      }
    }
    return { product, url: snapshot.url, title: snapshot.title, ...(shot ? { shot } : {}) };
  } catch {
    return { product: null, url: tab.url ?? '', title: tab.title ?? '', error: 'This page does not allow reading.' };
  }
}

export async function runPriceChecks(): Promise<void> {
  try {
    const settings = await loadSettings();
    let session = await loadSession();
    if ((settings.route === 'kriko' || settings.search.provider === 'kriko') && !session && !(await signedOut())) {
      try {
        session = await createSession(settings);
      } catch {
        return;
      }
    }
    const account = await loadMagnetAccount().catch(() => null);
    await checkDueWatches(settings, session, settings.language, false, account);
  } catch {
    // A failed round waits for the next alarm.
  }
}

async function syncContextMenu(language?: 'en' | 'tr'): Promise<void> {
  const lang = language ?? (await loadSettings()).language;
  const title = lang === 'tr' ? 'Kriko ile kontrol et' : 'Check with Kriko';
  try {
    await browser.contextMenus.removeAll();
    await browser.contextMenus.create({
      id: CONTEXT_ID,
      title,
      contexts: ['page', 'selection', 'link'],
    });
  } catch {
    // Context menus may be unavailable in restricted contexts.
  }
}

export function handleRuntimeMessage(
  raw: unknown,
  sender: { id?: string; url?: string; tab?: { id?: number }; frameId?: number },
  sendResponse: (response?: unknown) => void,
): boolean | undefined {
  const message = raw as RuntimeMessage;
  if (!message || typeof message !== 'object' || typeof message.type !== 'string') return undefined;
  if (sender.id !== undefined && sender.id !== browser.runtime.id) return undefined;
  const type = message.type as string;
  if (type === 'agents:detect') {
    answerAgentMessage(agentApis(), raw, sender)
      .then(sendResponse)
      .catch((error: unknown) => sendResponse({ ok: false, state: 'not-installed', error: error instanceof Error ? error.message : 'The agent host could not be checked.' }));
    return true;
  }
  if (message.type === 'nudge:detected') {
    void setBadge(sender.tab?.id, message.product ? '•' : '');
    return undefined;
  }
  if (type === 'ping') {
    sendResponse({ ok: true, at: Date.now() });
    return true;
  }
  if (message.type === 'nudge:open') {
    void openPanel(sender.tab?.id, 'open');
    return undefined;
  }
  if (message.type === 'nudge:dismiss') {
    const host = typeof message.host === 'string' ? message.host.trim().toLowerCase() : '';
    const site = HOSTNAME.test(host) ? hostOf(`https://${host}`) : '';
    if (site) {
      void loadSettings().then(async (settings) => {
        if (!settings.nudge.sitesOff.includes(site)) {
          await browser.storage.local.set({
            'kriko.settings.v1': {
              ...settings,
              nudge: { ...settings.nudge, sitesOff: [...settings.nudge.sitesOff, site].slice(-500) },
            },
          });
        }
      }).catch(() => undefined);
    }
    return undefined;
  }
  if (message.type === 'compare:open') {
    openCompare(message.payload, message.panelWidth, message.top, message.workArea)
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => {
        console.warn('[kriko] compare window failed', error);
        sendResponse({ ok: false });
      });
    return true;
  }
  if (message.type === 'k:open') {
    const product = message.product;
    if (!product || typeof product.key !== 'string' || typeof product.title !== 'string' || typeof product.url !== 'string') return undefined;
    openRemembered(sender.tab?.id, product)
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => {
        console.warn('[kriko] the pressed product could not be opened', error);
        sendResponse({ ok: false });
      });
    return true;
  }
  if (message.type === 'page:read') {
    readPage(Boolean(message.includeShot), sender.tab?.id)
      .then(sendResponse)
      .catch((error: unknown) => sendResponse({ product: null, url: '', title: '', error: String(error) }));
    return true;
  }
  if (message.type === 'page:open-panel') {
    if (typeof message.question !== 'string' || !message.question.trim()) return undefined;
    pending(message.question)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  return undefined;
}

export default defineBackground(() => {
  void pinActionToHover();
  void loadSettings().then((settings) => { cachedSurface = settings.surface; }).catch(() => undefined);
  installAgentHandlers(agentApis());
  syncUninstallUrl();

  browser.runtime.onInstalled.addListener((details) => {
    void pinActionToHover();
    void browser.alarms.create(ALARM, { delayInMinutes: 5, periodInMinutes: 60 });
    void syncContextMenu();
    void syncAnySite();
    if (details.reason === 'install') void openFirstRun();
  });

  browser.runtime.onStartup?.addListener(() => {
    void pinActionToHover();
    void browser.alarms.create(ALARM, { delayInMinutes: 5, periodInMinutes: 60 });
    void syncContextMenu();
    void syncAnySite();
  });

  browser.action.onClicked.addListener((tab) => {
    if (tab.id !== undefined && browser.sidePanel?.open && (cachedSurface === 'sidepanel' || isRestrictedUrl(tab.url))) {
      // Call sidePanel.open inside the click gesture before any await, or the browser drops the gesture.
      browser.sidePanel.open({ tabId: tab.id }).catch(() => void openPanel(tab.id));
      return;
    }
    // The very first click after install or a browser start can arrive while the
    // side-panel behaviour is still being pinned off; Edge would open its own
    // sidebar instead of firing this listener's panel. Await the pin first.
    void pinActionToHover().then(() => openPanel(tab.id));
  });

  browser.commands.onCommand.addListener((command) => {
    if (command === 'open-kriko') void openPanel();
  });

  browser.contextMenus.onClicked.addListener((info) => {
    void loadSettings().then((settings) => {
      const tr = settings.language === 'tr';
      const stem = tr ? 'Bu ürünle bilinen sorunlar neler?' : 'What is known to go wrong with this product?';
      const question = info.selectionText?.trim()
        ? `${stem} ${info.selectionText.trim().slice(0, 300)}`
        : info.linkUrl
          ? `${stem} ${info.linkUrl.slice(0, 500)}`
          : stem;
      return pending(question);
    }).catch(() => undefined);
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) void runPriceChecks();
  });

  browser.permissions.onAdded.addListener(() => void syncAnySite());
  browser.permissions.onRemoved.addListener(() => void syncAnySite());

  browser.tabs.onUpdated.addListener((tabId, change) => {
    if (change.status === 'loading') void setBadge(tabId, '');
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes['kriko.settings.v1']) {
      const prev = normalizeSettings(changes['kriko.settings.v1'].oldValue);
      const next = normalizeSettings(changes['kriko.settings.v1'].newValue);
      cachedSurface = next.surface;
      if (prev.nudge.anySite !== next.nudge.anySite) void syncAnySite();
      if (prev.language !== next.language) void syncContextMenu(next.language);
    }
  });

  // Chrome and Firefox both expose the callback form under `chrome`; WXT's
  // `browser` wrapper is promise-shaped, so the response channel is taken from
  // the native namespace instead.
  const nativeChrome = (globalThis as unknown as {
    chrome?: { runtime?: { onMessage?: { addListener(fn: typeof handleRuntimeMessage): void } } };
  }).chrome;
  if (nativeChrome?.runtime?.onMessage) {
    nativeChrome.runtime.onMessage.addListener(handleRuntimeMessage);
  } else {
    browser.runtime.onMessage.addListener((raw, sender) => {
      let resolveReply!: (response?: unknown) => void;
      let settled = false;
      const promise = new Promise((resolve) => {
        resolveReply = (response) => {
          settled = true;
          resolve(response);
        };
      });
      const keepOpen = handleRuntimeMessage(
        raw,
        sender as { id?: string; url?: string; tab?: { id?: number }; frameId?: number },
        resolveReply,
      );
      return keepOpen || settled ? promise : undefined;
    });
  }
});
