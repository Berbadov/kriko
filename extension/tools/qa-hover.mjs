/**
 * Hover panel QA: real extension, real fixture pages, mocked model/search.
 * Covers drag, snap, resize, minimise, tabs, page card, the in-panel compare
 * growth and the WCAG contrast pass, in EN/TR and light/dark.
 * Screenshots go to .qa/.
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

import { auditContrast, printContrastTable } from './contrast.mjs';

const dist = join(process.cwd(), '.output', 'chrome-mv3');
const out = join(process.cwd(), '.qa');
mkdirSync(out, { recursive: true });

const productPage = (title, brand, price, currency) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', name: title,
  brand: { '@type': 'Brand', name: brand }, model: 'TEST-1',
  offers: { '@type': 'Offer', price, priceCurrency: currency, availability: 'https://schema.org/InStock' },
})}</script></head><body><h1>${title}</h1><p>${price} ${currency}</p></body></html>`;

const article = `<!doctype html><html><head><meta charset="utf-8"><title>Article</title>
<style>* { all: unset !important; display: revert !important; box-sizing: border-box !important; }
body { padding: 40px !important; font-family: system-ui !important; }
header { position: fixed !important; inset: 0 0 auto 0 !important; height: 64px !important; background: #222 !important; }
.consent { position: fixed !important; left: 0 !important; right: 0 !important; bottom: 0 !important; height: 120px !important; background: #111 !important; color: white !important; display: flex !important; align-items: center !important; gap: 12px !important; padding: 20px !important; }
button { border: 1px solid white !important; padding: 8px 12px !important; color: white !important; }
</style></head><body><header></header><main><h1 style="font-size:40px;margin-top:90px">A plain article</h1><p style="max-width:600px">Long form text that should stay untouched under the panel.</p></main>
<div class="consent" role="dialog" aria-label="Cookie consent"><span>We use cookies.</span><button>Accept</button><button aria-label="Reject">Reject</button></div></body></html>`;

const sse = (frames) => frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('') + 'data: [DONE]\n\n';
const toolFrame = sse([
  { id: 'c1', object: 'chat.completion.chunk', created: 1, model: 'x', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'search', arguments: JSON.stringify({ query: 'Samsung A55 known problems' }) } }] }, finish_reason: null }] },
  { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
]);
const answerFrame = sse([
  { id: 'c2', object: 'chat.completion.chunk', created: 2, model: 'x', choices: [{ index: 0, delta: { content: 'Owners report a green line after updates [1] and battery heat in long calls [2].\n\nOptions: Check the battery | Compare with the A54 | Find a cheaper shop' } }] },
  { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } },
]);
const answerTrFrame = sse([
  { id: 'c3', object: 'chat.completion.chunk', created: 3, model: 'x', choices: [{ index: 0, delta: { content: "Renault Megane 4'te EDC şanzıman sarsıntısı [1] ve R-Link ekran donması [2] bildiriliyor.\n\nOptions: Pili kontrol et | A54 ile karşılaştır | Daha ucuz mağaza bul" } }] },
  { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } },
]);

const browser = await chromium.launchPersistentContext(join(out, `hover-profile-${Date.now()}`), {
  channel: 'chromium', headless: false, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, '--no-first-run'],
});
const errors = [];
const contrast = [];
let worker = browser.serviceWorkers()[0];
if (!worker) worker = await browser.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(worker.url()).host;

await browser.route('https://api.openai.com/**', async (route) => {
  const body = route.request().postDataJSON();
  const hasTool = (body.messages ?? []).some((message) => message.role === 'tool');
  const userText = JSON.stringify((body.messages ?? []).filter((message) => message.role === 'user').at(-1)?.content ?? '');
  if (hasTool) await new Promise((resolve) => setTimeout(resolve, 1200));
  const answer = /kronik|Megane/i.test(userText) ? answerTrFrame : answerFrame;
  await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: hasTool ? answer : toolFrame });
});
await browser.route('https://api.search.brave.com/**', (route) => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify({ web: { results: [
    { url: 'https://www.trendyol.com/samsung/a55-yorumlar', title: 'A55 owner reports', description: 'Green line after update.' },
    { url: 'https://www.amazon.com/samsung-a55-review', title: 'A55 battery heat', description: 'Heat in long calls.' },
  ] } }),
}));
await browser.route('https://www.trendyol.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: productPage('Samsung Galaxy A55 128 GB', 'Samsung', '18999', 'TRY') }));
await browser.route('https://www.amazon.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: productPage('Samsung Galaxy A55 5G', 'Samsung', '399', 'USD') }));
await browser.route('https://www.idealo.de/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: article }));

const settings = {
  firstRun: false, language: 'en', currency: 'USD', gateway: 'https://api.kriko.cc', surface: 'hover', theme: 'light',
  route: 'own',
  own: { provider: 'openai', apiKey: 'sk-test', model: 'gpt-5-mini', baseUrl: '' },
  search: { provider: 'brave', apiKey: 'brave-test', backup: 'kriko', backupApiKey: '' },
  nudge: { global: true, sitesOff: [], anySite: false },
  notifications: false, telemetry: { usage: false, content: false }, ads: { publisherId: '' },
};
const setup = await browser.newPage();
await setup.goto(`chrome-extension://${id}/sidepanel.html`);
await setup.evaluate(async (value) => chrome.storage.local.set({ 'kriko.settings.v1': value }), settings);
await setup.close();

const setSettings = async (patch) => {
  const page = await browser.newPage();
  await page.goto(`chrome-extension://${id}/sidepanel.html`);
  await page.evaluate(async (value) => {
    const stored = await chrome.storage.local.get('kriko.settings.v1');
    await chrome.storage.local.set({ 'kriko.settings.v1': { ...stored['kriko.settings.v1'], ...value } });
  }, patch);
  await page.close();
};

const openHover = async (target) => {
  await target.bringToFront();
  return worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab?.id) return { error: 'no tab' };
    try {
      await chrome.storage.local.set({ 'kriko.hoverCommand.v1': 'open' });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['/hover-panel.js'] });
      return { ok: true, tabId: tab.id };
    } catch (error) {
      return { error: String(error) };
    }
  });
};

const waitPanelFrame = async (target) => {
  for (let index = 0; index < 60; index += 1) {
    const frame = target.frames().find((item) => item.url().includes('panel.html'));
    if (frame) return frame;
    await target.waitForTimeout(100);
  }
  return null;
};

const hostRect = (target) => target.evaluate(() => {
  const host = document.getElementById('kriko-hover-host');
  const wrap = host?.shadowRoot?.querySelector('.host');
  if (!wrap) return null;
  const box = wrap.getBoundingClientRect();
  return { left: box.left, top: box.top, width: box.width, height: box.height };
});

const hostState = (target) => target.evaluate(() => {
  const host = document.getElementById('kriko-hover-host');
  const shadow = host?.shadowRoot;
  return {
    present: Boolean(host),
    frameHidden: Boolean(shadow?.querySelector('.frame')?.classList.contains('hidden')),
    bubbleHidden: Boolean(shadow?.querySelector('.bubble')?.classList.contains('hidden')),
    theme: host?.shadowRoot?.querySelector('iframe')?.contentDocument?.documentElement?.dataset?.theme ?? null,
  };
});

const closePanel = async (target) => {
  const current = await waitPanelFrame(target);
  if (current) await current.locator('.topbar .icon-button').last().click().catch(() => undefined);
  await target.waitForTimeout(350);
};

const clickBubble = async (target) => {
  const box = await target.evaluate(() => {
    const bubble = document.getElementById('kriko-hover-host')?.shadowRoot?.querySelector('.bubble');
    if (!bubble) return null;
    const rect = bubble.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  if (!box) return;
  await target.mouse.click(box.x, box.y);
};

const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(error.message));
await page.goto('https://www.trendyol.com/samsung/a55');
await page.waitForSelector('#kriko-nudge-host', { state: 'attached', timeout: 15000 });

await openHover(page);
await page.waitForFunction(() => Boolean(document.getElementById('kriko-hover-host')), undefined, { timeout: 15000 });
let frame = await waitPanelFrame(page);
if (!frame) throw new Error('hover iframe did not load');
await frame.locator('.composer').waitFor({ timeout: 15000 });
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, '20-hover-open.png') });
contrast.push(await auditContrast(frame, 'hover · empty · EN light'));

const pageCardShown = await frame.locator('.page-card').count();
const tabCount = await frame.locator('.tabbar-item').count();
await page.screenshot({ path: join(out, '36-hover-page-card.png') });

await frame.locator('body').press('Escape');
await page.waitForTimeout(350);
const escMinimised = await hostState(page);
await page.screenshot({ path: join(out, '25-hover-minimised.png') });
await clickBubble(page);
await page.waitForTimeout(400);
const restored = await hostState(page);

// Drag by the header, then magnetically snap to the left edge.
frame = await waitPanelFrame(page);
const before = await hostRect(page);
await page.mouse.move(before.left + 200, before.top + 20);
await page.mouse.down();
await page.mouse.move(80, before.top + 160, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, '23-hover-dragged.png') });
const dragged = await hostRect(page);
await page.mouse.move(dragged.left + 180, dragged.top + 20);
await page.mouse.down();
await page.mouse.move(4, 300, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(300);
const snapped = await hostRect(page);
await page.screenshot({ path: join(out, '24-hover-snapped.png') });

// Drag by the grip handle, fast: the panel must follow the pointer exactly.
frame = await waitPanelFrame(page);
const gripHandle = await frame.locator('.grip-head').first().boundingBox();
const gripBefore = await hostRect(page);
let gripFollowed = false;
if (gripHandle) {
  await page.mouse.move(gripHandle.x + gripHandle.width / 2, gripHandle.y + gripHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(gripHandle.x + gripHandle.width / 2 + 100, gripHandle.y + gripHandle.height / 2 + 40, { steps: 3 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const gripAfter = await hostRect(page);
  await page.mouse.move(gripHandle.x + 400, gripHandle.y + 300);
  const gripSettled = await hostRect(page);
  gripFollowed = Math.abs(gripAfter.left - gripBefore.left - 100) <= 1 && Math.abs(gripSettled.left - gripAfter.left) < 1;
}

// Resize from the south-east corner.
const gripBox = await page.evaluate(() => {
  const handle = document.getElementById('kriko-hover-host')?.shadowRoot?.querySelector('.rz.se');
  if (!handle) return null;
  const rect = handle.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
});
let resized = snapped;
if (gripBox) {
  await page.mouse.move(gripBox.x, gripBox.y);
  await page.mouse.down();
  await page.mouse.move(gripBox.x + 120, gripBox.y + 90, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  resized = await hostRect(page);
  await page.screenshot({ path: join(out, '37-hover-resized-corner.png') });
}

// Double-click the header to compact, then back to tall.
frame = await waitPanelFrame(page);
await page.mouse.dblclick(resized.left + 200, resized.top + 20);
await page.waitForTimeout(400);
const compact = await hostRect(page);
await page.screenshot({ path: join(out, '38-hover-compact.png') });
await page.mouse.dblclick(compact.left + 200, compact.top + 20);
await page.waitForTimeout(400);
const tall = await hostRect(page);

// The question, answer, source sheet and drawer.
await frame.getByRole('textbox').fill('Should I buy the Samsung Galaxy A55? What is known to go wrong?');
await frame.getByRole('textbox').press('Enter');
await page.waitForTimeout(350);
await page.screenshot({ path: join(out, '21-hover-loading.png') });
await frame.locator('.answer-text').waitFor({ timeout: 60000 });
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, '22-hover-answer.png') });
contrast.push(await auditContrast(frame, 'hover · answer · EN light'));
const enHeading = await frame.locator('.answer-title').first().innerText();
const enFollowups = await frame.locator('.followup').allInnerTexts();
const enAnswer = await frame.locator('.answer-text').first().innerText();
const quota = await frame.locator('.quota').innerText();

await frame.locator('.source-open').click();
await frame.locator('.sheet').waitFor({ timeout: 5000 });
await page.waitForTimeout(250);
await page.screenshot({ path: join(out, '31-hover-source-sheet.png') });
contrast.push(await auditContrast(frame, 'hover · source sheet · EN light'));
await frame.locator('.sheet').getByRole('button', { name: 'Close' }).click();

await frame.locator('.topbar').getByRole('button', { name: 'History' }).click();
await frame.locator('.drawer').waitFor({ timeout: 5000 });
await page.waitForTimeout(350);
await page.screenshot({ path: join(out, '29-hover-drawer.png') });
contrast.push(await auditContrast(frame, 'hover · drawer · EN light'));
await frame.locator('.drawer-scrim').click({ position: { x: 380, y: 20 } });
await page.waitForTimeout(200);

// In-panel compare: the panel grows in place while the columns stagger in.
await frame.getByRole('tab', { name: 'Compare' }).click();
await frame.locator('.compare-screen').waitFor({ timeout: 10000 });
const baseWidth = (await hostRect(page))?.width ?? 0;
const compareInput = frame.getByRole('textbox', { name: 'Add a product to compare' });
await compareInput.fill('Samsung Galaxy A55');
await compareInput.press('Enter');
await page.waitForTimeout(250);
await compareInput.fill('Samsung Galaxy A54');
await compareInput.press('Enter');
await frame.waitForFunction(() => document.querySelectorAll('.compare-col').length >= 2, undefined, { timeout: 10000 });
await page.screenshot({ path: join(out, '39-compare-grow-1.png') });
await page.waitForTimeout(140);
await page.screenshot({ path: join(out, '39-compare-grow-2.png') });
await page.waitForTimeout(320);
await page.screenshot({ path: join(out, '39-compare-grow-3.png') });
const grownWidth = (await hostRect(page))?.width ?? 0;
contrast.push(await auditContrast(frame, 'hover · compare · EN light'));

await compareInput.fill('Samsung Galaxy A53');
await compareInput.press('Enter');
await frame.waitForFunction(() => document.querySelectorAll('.compare-col').length >= 3, undefined, { timeout: 10000 });
await page.waitForTimeout(600);
await page.screenshot({ path: join(out, '40-compare-three.png') });
const compareColumns = await frame.locator('.compare-col').count();
const compareTabBadge = await frame.locator('.tabbar-badge').first().innerText().catch(() => '');

// Same surface in Turkish and dark.
await closePanel(page);
await setSettings({ language: 'tr', theme: 'dark' });
await page.emulateMedia({ colorScheme: 'dark' });
await openHover(page);
await page.waitForFunction(() => Boolean(document.getElementById('kriko-hover-host')), undefined, { timeout: 15000 });
const trFrame = await waitPanelFrame(page);
if (!trFrame) throw new Error('tr panel did not load');
await trFrame.locator('.composer').waitFor({ timeout: 15000 });
await trFrame.getByRole('textbox').fill('Renault Megane 4 kronik sorunları neler?');
await trFrame.getByRole('textbox').press('Enter');
await trFrame.locator('.answer-text').waitFor({ timeout: 60000 });
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, '32-hover-tr-dark.png') });
contrast.push(await auditContrast(trFrame, 'hover · answer · TR dark'));
const trHeading = await trFrame.locator('.answer-title').first().innerText();
const trFollowups = await trFrame.locator('.followup').allInnerTexts();
const trChrome = await trFrame.evaluate(() => ({
  history: document.querySelector('.topbar button[aria-label]')?.getAttribute('aria-label') ?? '',
  compare: [...document.querySelectorAll('.row button')].map((node) => node.textContent?.trim()).filter((text) => text === 'Karşılaştır' || text === 'Compare'),
  mode: document.querySelector('.mode-trigger')?.textContent?.trim() ?? '',
  quota: document.querySelector('.quota')?.textContent?.trim() ?? '',
  placeholder: document.querySelector('.composer textarea')?.getAttribute('placeholder') ?? '',
  theme: document.querySelector('.app')?.getAttribute('data-theme') ?? '',
}));
const trFonts = await trFrame.evaluate(async () => {
  await document.fonts.ready;
  const families = new Set();
  const serif = [];
  for (const element of document.querySelectorAll('body *')) {
    const ownText = Array.from(element.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim())
      .map((node) => (node.textContent ?? '').trim())
      .join(' ');
    if (!ownText) continue;
    const family = getComputedStyle(element).fontFamily;
    families.add(family);
    if (/(newsreader|georgia|times|serif)/i.test(family) && !/sans-serif/i.test(family)) {
      serif.push({ element: element.className || element.tagName, family, text: ownText.slice(0, 40) });
    }
  }
  return {
    figtree: document.fonts.check('16px Figtree') && document.fonts.check('700 20px Figtree'),
    titleFamily: getComputedStyle(document.querySelector('.answer-title')).fontFamily,
    titleWeight: getComputedStyle(document.querySelector('.answer-title')).fontWeight,
    families: [...families],
    serif,
    loaded: [...document.fonts].map((face) => `${face.family} ${face.weight} ${face.status}`),
  };
});

// Browser preference fights the setting: the setting must win on the hover surface too.
await setSettings({ language: 'en', theme: 'light' });
await page.emulateMedia({ colorScheme: 'dark' });
const darkOsFrame = await (async () => {
  const current = await waitPanelFrame(page);
  await current?.locator('.topbar .icon-button').last().click().catch(() => undefined);
  await page.waitForTimeout(300);
  await openHover(page);
  await page.waitForFunction(() => Boolean(document.getElementById('kriko-hover-host')), undefined, { timeout: 15000 });
  const next = await waitPanelFrame(page);
  await next?.locator('.composer').waitFor({ timeout: 15000 });
  await page.waitForTimeout(300);
  return next;
})();
const lightTheme = darkOsFrame ? await darkOsFrame.evaluate(() => ({
  attr: document.querySelector('.app')?.getAttribute('data-theme'),
  background: getComputedStyle(document.querySelector('.app')).backgroundColor,
  greeting: getComputedStyle(document.querySelector('.landing-title')).color,
})) : null;
await page.screenshot({ path: join(out, '41-hover-setting-light-os-dark.png') });
if (darkOsFrame) contrast.push(await auditContrast(darkOsFrame, 'hover · empty · setting light / OS dark'));

// EN dark answer for the matrix.
await setSettings({ language: 'en', theme: 'dark' });
await page.emulateMedia({ colorScheme: 'light' });
const enDark = await (async () => {
  const current = await waitPanelFrame(page);
  await current?.locator('.topbar .icon-button').last().click().catch(() => undefined);
  await page.waitForTimeout(350);
  await openHover(page);
  await page.waitForFunction(() => Boolean(document.getElementById('kriko-hover-host')), undefined, { timeout: 15000 });
  const next = await waitPanelFrame(page);
  if (!next) throw new Error('en dark panel did not load');
  await next.locator('.composer').waitFor({ timeout: 15000 });
  await next.getByRole('textbox').fill('Should I buy the Samsung Galaxy A55? What is known to go wrong?');
  await next.getByRole('textbox').press('Enter');
  await next.locator('.answer-text').waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
  return next;
})();
await page.screenshot({ path: join(out, '34-hover-en-dark.png') });
contrast.push(await auditContrast(enDark, 'hover · answer · EN dark'));
const enDarkTitle = await enDark.locator('.answer-title').first().innerText();

// TR light.
await setSettings({ language: 'tr', theme: 'light' });
await page.emulateMedia({ colorScheme: 'light' });
const trLight = await (async () => {
  const current = await waitPanelFrame(page);
  await current?.locator('.topbar .icon-button').last().click().catch(() => undefined);
  await page.waitForTimeout(350);
  await openHover(page);
  await page.waitForFunction(() => Boolean(document.getElementById('kriko-hover-host')), undefined, { timeout: 15000 });
  const next = await waitPanelFrame(page);
  if (!next) throw new Error('tr light panel did not load');
  await next.locator('.composer').waitFor({ timeout: 15000 });
  await next.getByRole('textbox').fill('Renault Megane 4 kronik sorunları neler?');
  await next.getByRole('textbox').press('Enter');
  await next.locator('.answer-text').waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
  return next;
})();
await page.screenshot({ path: join(out, '35-hover-tr-light.png') });
contrast.push(await auditContrast(trLight, 'hover · answer · TR light'));
const trMode = await trLight.locator('.mode-trigger').innerText();
await trLight.locator('.mode-trigger').click();
await page.waitForTimeout(200);
await page.screenshot({ path: join(out, '33-mode-menu-tr.png') });
contrast.push(await auditContrast(trLight, 'hover · mode menu · TR light'));

// Aggressive reset page and Amazon fixture.
await closePanel(page);
const articlePage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await articlePage.goto('https://www.idealo.de/artikel/plain');
await openHover(articlePage);
await articlePage.waitForFunction(() => Boolean(document.getElementById('kriko-hover-host')), undefined, { timeout: 15000 });
await articlePage.waitForTimeout(300);
await articlePage.screenshot({ path: join(out, '26-hover-reset-page.png') });

const amazonPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await amazonPage.goto('https://www.amazon.com/samsung-a55');
await amazonPage.waitForSelector('#kriko-nudge-host', { state: 'attached', timeout: 15000 });
await openHover(amazonPage);
await amazonPage.waitForFunction(() => Boolean(document.getElementById('kriko-hover-host')), undefined, { timeout: 15000 });
const amazonFrame = await waitPanelFrame(amazonPage);
await amazonFrame?.locator('.composer').waitFor({ timeout: 15000 });
await amazonPage.screenshot({ path: join(out, '27-hover-amazon.png') });
contrast.push(await auditContrast(amazonFrame, 'hover · empty · TR light over Amazon'));

// Minimise to the bubble and drag it.
await amazonFrame?.locator('body').press('Escape');
await amazonPage.waitForTimeout(300);
const bubbleBefore = await amazonPage.evaluate(() => {
  const bubble = document.getElementById('kriko-hover-host')?.shadowRoot?.querySelector('.bubble');
  if (!bubble) return null;
  const rect = bubble.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
});
if (bubbleBefore) {
  await amazonPage.mouse.move(bubbleBefore.x, bubbleBefore.y);
  await amazonPage.mouse.down();
  await amazonPage.mouse.move(bubbleBefore.x - 120, bubbleBefore.y - 80, { steps: 8 });
  await amazonPage.mouse.up();
  await amazonPage.waitForTimeout(200);
  await amazonPage.screenshot({ path: join(out, '42-hover-bubble-dragged.png') });
}
const bubbleAfter = await amazonPage.evaluate(() => {
  const bubble = document.getElementById('kriko-hover-host')?.shadowRoot?.querySelector('.bubble');
  if (!bubble) return null;
  const rect = bubble.getBoundingClientRect();
  return { x: rect.x, y: rect.y };
});

const results = {
  pageCardShown,
  tabCount,
  escMinimised,
  restored,
  dragged: Boolean(dragged && before && Math.abs(dragged.left - before.left) > 2),
  snappedLeft: snapped?.left === 8,
  gripFollowed,
  resizedFromCorner: Boolean(gripBox && resized && resized.width > snapped.width && resized.height > snapped.height),
  compactHeight: compact?.height ?? null,
  tallHeight: tall?.height ?? null,
  enHeading,
  enFollowups,
  enAnswer,
  quota,
  baseWidth,
  grownWidth,
  compareColumns,
  compareTabBadge,
  trHeading,
  trFollowups,
  trChrome,
  trFonts,
  noSerif: trFonts.serif.length === 0,
  trMode,
  lightTheme,
  enDarkTitle,
  bubbleDragged: Boolean(bubbleBefore && bubbleAfter && (Math.abs(bubbleAfter.x - bubbleBefore.x) > 10 || Math.abs(bubbleAfter.y - bubbleBefore.y) > 10)),
  contrast: contrast.map((row) => ({ label: row.label, checked: row.checked, worst: row.worst, failures: row.failures.length })),
  errors,
};
printContrastTable(contrast);
console.log(JSON.stringify(results, null, 2));
await browser.close();
