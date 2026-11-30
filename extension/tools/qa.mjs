/**
 * Smoke-test the built Chrome extension in a real Chromium. The provider and
 * search are mocked at the network boundary; no real key or Kriko account is
 * used. Screenshots go to extension/.qa/ (gitignored).
 *
 *   bun run build && bun tools/qa.mjs
 */

import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

import { auditContrast, auditFonts, printContrastTable, printFontTable } from './contrast.mjs';

const out = join(process.cwd(), '.qa');
const dist = join(process.cwd(), '.output', 'chrome-mv3');
const profile = join(process.cwd(), '.qa', `profile-${Date.now()}`);

rmSync(profile, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const sse = (frames) => frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('') + 'data: [DONE]\n\n';

const toolFrame = sse([
  {
    id: 'chatcmpl-1', object: 'chat.completion.chunk', created: 1, model: 'gpt-5-mini',
    choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'search', arguments: JSON.stringify({ query: 'Samsung Galaxy A55 known problems', kind: 'forums' }) } }] }, finish_reason: null }],
  },
  { id: 'chatcmpl-1', object: 'chat.completion.chunk', created: 1, model: 'gpt-5-mini', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
]);

const answerFrame = sse([
  {
    id: 'chatcmpl-2', object: 'chat.completion.chunk', created: 2, model: 'gpt-5-mini',
    choices: [{ index: 0, delta: { content: 'Owners report a green line on the display after updates [1], and battery heat in long calls [2].' }, finish_reason: null }],
  },
  {
    id: 'chatcmpl-2', object: 'chat.completion.chunk', created: 2, model: 'gpt-5-mini',
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1200, completion_tokens: 40, total_tokens: 1240 },
  },
]);

const productPage = `<!doctype html><html lang="tr"><head><meta charset="utf-8">
<title>Samsung Galaxy A55 5G 128 GB | Trendyol</title>
<meta property="og:type" content="product">
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: 'Samsung Galaxy A55 5G 128 GB Akıllı Telefon',
  brand: { '@type': 'Brand', name: 'Samsung' },
  model: 'SM-A556E',
  image: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="%23cfd8e3"/></svg>',
  offers: { '@type': 'Offer', price: '18999.00', priceCurrency: 'TRY', availability: 'https://schema.org/InStock' },
})}</script></head>
<body><h1>Samsung Galaxy A55 5G 128 GB</h1><p>18.999 TL</p></body></html>`;

const browser = await chromium.launchPersistentContext(profile, {
  channel: 'chromium',
  headless: true,
  viewport: { width: 420, height: 860 },
  args: [
    `--disable-extensions-except=${dist}`,
    `--load-extension=${dist}`,
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

const errors = [];
const results = {};

try {
  await browser.route('https://api.openai.com/**', async (route) => {
    const request = route.request();
    if (!request.url().includes('/chat/completions')) return route.fulfill({ status: 404, body: '{}' });
    const body = request.postDataJSON();
    const hasToolResult = (body.messages ?? []).some((message) => message.role === 'tool');
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
      body: hasToolResult ? answerFrame : toolFrame,
    });
  });

  await browser.route('https://api.search.brave.com/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        web: {
          results: [
            { url: 'https://www.trendyol.com/samsung/galaxy-a55-yorumlar', title: 'Samsung Galaxy A55 5G kullanıcı yorumları', description: 'Ekranda güncelleme sonrası yeşil çizgi bildirildi.' },
            { url: 'https://www.hepsiburada.com/samsung-galaxy-a55-degerlendirme', title: 'Galaxy A55 pil ve ısınma yorumları', description: 'Uzun aramalarda ısınma ve pil tüketimi.' },
          ],
        },
      }),
    });
  });

  await browser.route('https://www.trendyol.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: productPage });
  });

  let worker = browser.serviceWorkers()[0];
  if (!worker) worker = await browser.waitForEvent('serviceworker', { timeout: 15000 });
  worker.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(`worker: ${message.text()}`);
  });
  const extensionId = new URL(worker.url()).host;
  results.workerAlive = await worker.evaluate(() => {
    try {
      return { listeners: chrome.runtime.onMessage.hasListeners(), windows: typeof chrome.windows };
    } catch (error) {
      return String(error);
    }
  });
  results.extensionId = extensionId;

  const panel = await browser.newPage();
  const contrast = [];
  const fonts = [];
  panel.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  panel.on('pageerror', (error) => errors.push(error.message));

  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.waitForSelector('.firstrun', { timeout: 15000 });
  await panel.screenshot({ path: join(out, '01-first-run.png'), fullPage: true });
  contrast.push(await auditContrast(panel, 'side panel · first run · EN light'));
  fonts.push(await auditFonts(panel, 'side panel · first run · EN light'));

  await panel.getByRole('button', { name: 'My own API key' }).click();
  await panel.locator('input[type="password"]').fill('sk-test-not-a-real-key');
  await panel.getByRole('button', { name: 'Start' }).click();
  await panel.waitForSelector('.composer', { timeout: 15000 });
  contrast.push(await auditContrast(panel, 'side panel · empty · EN light'));
  results.firstRunSaved = await panel.evaluate(async () => {
    const stored = await chrome.storage.local.get('kriko.settings.v1');
    const settings = stored['kriko.settings.v1'];
    return { firstRun: settings?.firstRun, route: settings?.route, keySaved: settings?.own?.apiKey === 'sk-test-not-a-real-key' };
  });

  await panel.evaluate(async () => {
    const stored = await chrome.storage.local.get('kriko.settings.v1');
    const settings = stored['kriko.settings.v1'];
    settings.search = { provider: 'brave', apiKey: 'brave-test-key' };
    await chrome.storage.local.set({ 'kriko.settings.v1': settings });
  });

  await panel.locator('.mode-trigger').click();
  await panel.getByRole('option', { name: /Find/ }).click();
  await panel.getByRole('textbox', { name: 'Your question' }).fill('Should I buy the Samsung Galaxy A55? Find the known problems.');
  await panel.getByRole('textbox', { name: 'Your question' }).press('Enter');
  await panel.waitForSelector('.answer-text', { timeout: 60000 });
  await panel.waitForFunction(() => document.querySelectorAll('.source').length >= 2, undefined, { timeout: 30000 });
  results.answer = await panel.locator('.answer-text').innerText();
  results.sourceCount = await panel.locator('.source').count();
  await panel.screenshot({ path: join(out, '02-chat-answer.png'), fullPage: true });
  contrast.push(await auditContrast(panel, 'side panel · answer · EN light'));
  fonts.push(await auditFonts(panel, 'side panel · answer · EN light'));

  await panel.locator('.source-open').click();
  await panel.waitForSelector('.sheet');
  await panel.waitForTimeout(250);
  contrast.push(await auditContrast(panel, 'side panel · source sheet · EN light'));
  await panel.keyboard.press('Escape');
  await panel.waitForTimeout(200);

  await panel.getByRole('button', { name: 'History' }).first().click();
  await panel.waitForSelector('.drawer');
  await panel.waitForTimeout(250);
  contrast.push(await auditContrast(panel, 'side panel · drawer · EN light'));
  await panel.keyboard.press('Escape');
  await panel.waitForTimeout(200);

  await panel.getByRole('textbox', { name: 'Your question' }).fill('samsung galaxy a5');
  await panel.waitForSelector('.suggestions', { timeout: 10000 });
  results.suggestions = await panel.locator('.sug-row').count();
  await panel.screenshot({ path: join(out, '09-suggestions.png') });
  await panel.getByRole('textbox', { name: 'Your question' }).fill('');

  await panel.getByRole('tab', { name: 'Compare' }).click();
  await panel.waitForSelector('.compare-screen', { timeout: 10000 });
  const compareInput = panel.getByRole('textbox', { name: 'Add a product to compare' });
  await compareInput.fill('Samsung Galaxy A55');
  await compareInput.press('Enter');
  await panel.waitForTimeout(250);
  await compareInput.fill('Samsung Galaxy A54');
  await compareInput.press('Enter');
  await panel.waitForFunction(() => document.querySelectorAll('.compare-col').length >= 2, undefined, { timeout: 10000 });
  await panel.waitForTimeout(600);
  results.compareColumns = await panel.locator('.compare-col').count();
  await panel.screenshot({ path: join(out, '03-compare.png'), fullPage: true });
  contrast.push(await auditContrast(panel, 'side panel · compare · EN light'));
  fonts.push(await auditFonts(panel, 'side panel · compare · EN light'));

  const popup = browser.waitForEvent('page', { timeout: 15000 });
  await panel.getByRole('button', { name: 'Open in a window' }).click();
  const widths = [];
  for (let index = 0; index < 10; index += 1) {
    try {
      widths.push(await worker.evaluate(() => chrome.windows.getLastFocused().then((window) => window.width ?? 0)));
    } catch {
      break;
    }
    await panel.waitForTimeout(35);
  }
  results.compareWidths = widths;
  const compare = await popup;
  await compare.waitForLoadState('domcontentloaded');
  await compare.waitForSelector('.compare-column', { timeout: 15000 });
  await compare.setViewportSize({ width: 1120, height: 640 });
  await compare.waitForTimeout(450);
  await compare.screenshot({ path: join(out, '03-compare-window.png') });
  results.compareUrl = compare.url();
  results.compareWindowColumns = await compare.locator('.compare-column').count();

  const shop = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await shop.goto('https://www.trendyol.com/samsung/galaxy-a55-5g-p-123');
  await shop.waitForSelector('#kriko-nudge-host', { state: 'attached', timeout: 15000 });
  results.nudgePill = await shop.locator('#kriko-nudge-host').count();
  await shop.screenshot({ path: join(out, '04-retailer-pill.png'), fullPage: false });

  await panel.getByRole('button', { name: 'Settings' }).click();
  await panel.waitForSelector('.screen-title');
  await panel.screenshot({ path: join(out, '05-settings.png'), fullPage: true });
  contrast.push(await auditContrast(panel, 'side panel · settings · EN light'));
  fonts.push(await auditFonts(panel, 'side panel · settings · EN light'));
  results.settingsHeading = await panel.locator('.screen-title').first().innerText();

  await panel.getByRole('button', { name: /AI source/ }).click();
  await panel.waitForSelector('.screen-title');
  await panel.screenshot({ path: join(out, '06-ai-source.png'), fullPage: true });
  await panel.getByRole('button', { name: 'Back' }).click();
  await panel.getByRole('button', { name: /Priorities/ }).click();
  await panel.waitForSelector('.criteria-row');
  await panel.screenshot({ path: join(out, '07-priorities.png'), fullPage: true });
  await panel.getByRole('button', { name: 'Back' }).click();
  await panel.getByRole('button', { name: /Your sources/ }).click();
  await panel.waitForSelector('.src-row');
  await panel.screenshot({ path: join(out, '08-sources.png'), fullPage: true });
  contrast.push(await auditContrast(panel, 'side panel · sources · EN light'));

  // The extension's own theme must beat the browser preference in both directions.
  const setSettings = async (patch) => {
    await panel.evaluate(async (value) => {
      const stored = await chrome.storage.local.get('kriko.settings.v1');
      await chrome.storage.local.set({ 'kriko.settings.v1': { ...stored['kriko.settings.v1'], ...value } });
    }, patch);
    await panel.waitForTimeout(250);
  };

  await setSettings({ theme: 'light', language: 'en' });
  await panel.emulateMedia({ colorScheme: 'dark' });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.waitForSelector('.composer', { timeout: 15000 });
  await panel.screenshot({ path: join(out, '12-empty-light-setting-dark-os.png'), fullPage: true });
  results.lightSettingDarkOs = await panel.evaluate(() => document.querySelector('.app')?.getAttribute('data-theme'));
  contrast.push(await auditContrast(panel, 'side panel · empty · setting light / OS dark'));

  await setSettings({ theme: 'dark', language: 'tr' });
  await panel.emulateMedia({ colorScheme: 'light' });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.waitForSelector('.composer', { timeout: 15000 });
  await panel.screenshot({ path: join(out, '13-empty-dark-setting-light-os.png'), fullPage: true });
  results.darkSettingLightOs = await panel.evaluate(() => document.querySelector('.app')?.getAttribute('data-theme'));
  contrast.push(await auditContrast(panel, 'side panel · empty · setting dark / OS light'));

  await setSettings({ theme: 'dark', language: 'en' });
  await panel.emulateMedia({ colorScheme: 'dark' });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.waitForSelector('.composer', { timeout: 15000 });
  contrast.push(await auditContrast(panel, 'side panel · empty · EN dark'));

  await setSettings({ theme: 'light', language: 'tr' });
  await panel.emulateMedia({ colorScheme: 'light' });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.waitForSelector('.composer', { timeout: 15000 });
  await panel.screenshot({ path: join(out, '14-empty-tr-light.png'), fullPage: true });
  contrast.push(await auditContrast(panel, 'side panel · empty · TR light'));
  fonts.push(await auditFonts(panel, 'side panel · empty · TR light'));

  results.fonts = fonts.map((row) => ({ label: row.label, families: row.families, serif: row.serif.length, figtree: row.figtree }));
  results.contrast = contrast.map((row) => ({ label: row.label, checked: row.checked, worst: row.worst, failures: row.failures.length }));
  printContrastTable(contrast);
  printFontTable(fonts);

  results.consoleErrors = errors;
  console.log(JSON.stringify(results, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ...results, error: error instanceof Error ? error.message : String(error), consoleErrors: errors }, null, 2));
  throw error;
} finally {
  await browser.close();
}
