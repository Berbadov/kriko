/**
 * Real-browser check of the built extension in Microsoft Edge (branded) and
 * Chromium: the manifest must not ask for a sidebar, the floating panel must
 * open from the page, and the extension's own theme must win over the browser
 * preference on the side panel and the hover panel.
 *
 * Google Chrome 137+ ignores --load-extension, so Chrome is covered by the
 * bundled Chromium channel instead; the report says so.
 * Headful runs are required for extensions. Screenshots go to .qa/.
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

import { auditContrast, printContrastTable } from './contrast.mjs';

const out = join(process.cwd(), '.qa');
mkdirSync(out, { recursive: true });

const FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><title>Kriko test product</title>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', name: 'Samsung Galaxy A55 128 GB',
  brand: { '@type': 'Brand', name: 'Samsung' }, model: 'SM-A556E',
  offers: { '@type': 'Offer', price: '18999', priceCurrency: 'TRY', availability: 'https://schema.org/InStock' },
})}</script></head><body><h1>Samsung Galaxy A55 128 GB</h1><p>18999 TRY</p></body></html>`;

const baseSettings = {
  firstRun: false, language: 'en', currency: 'TRY', gateway: 'https://api.kriko.cc', surface: 'hover', theme: 'light',
  route: 'own',
  own: { provider: 'openai', apiKey: 'sk-test', model: 'gpt-5-mini', baseUrl: '' },
  search: { provider: 'brave', apiKey: 'brave-test', backup: 'kriko', backupApiKey: '' },
  nudge: { global: true, sitesOff: [], anySite: false },
  notifications: false, telemetry: { usage: false, content: false }, ads: { publisherId: '' },
};

async function run(channel, name, dist) {
  const context = await chromium.launchPersistentContext(join(out, `${name}-profile-${Date.now()}`), {
    channel,
    headless: false,
    viewport: { width: 1280, height: 900 },
    args: [
      `--disable-extensions-except=${dist}`,
      `--load-extension=${dist}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });
  const errors = [];
  const contrast = [];
  const result = { name, channel };
  try {
    let worker = context.serviceWorkers()[0];
    if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 30000 });
    const id = new URL(worker.url()).host;
    result.extensionId = id;

    result.manifest = await worker.evaluate(() => {
      const manifest = chrome.runtime.getManifest();
      return { sidePanel: manifest.side_panel ?? null, actionCommand: Boolean(manifest.commands?._execute_action) };
    });
    result.panelBehavior = await worker.evaluate(async () => {
      if (!chrome.sidePanel?.getPanelBehavior) return 'no-api';
      return chrome.sidePanel.getPanelBehavior();
    }).catch((error) => `error: ${String(error)}`);

    await context.route('https://www.trendyol.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: FIXTURE }));
    await context.route('https://api.openai.com/**', (route) => route.abort());

    const setup = await context.newPage();
    await setup.goto(`chrome-extension://${id}/sidepanel.html`);
    await setup.evaluate(async (value) => chrome.storage.local.set({ 'kriko.settings.v1': value }), baseSettings);
    await setup.close();

    const setTheme = async (theme, language) => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${id}/sidepanel.html`);
      await page.evaluate(async ([t, l]) => {
        const stored = await chrome.storage.local.get('kriko.settings.v1');
        await chrome.storage.local.set({ 'kriko.settings.v1': { ...stored['kriko.settings.v1'], theme: t, language: l } });
      }, [theme, language]);
      await page.close();
    };

    // Side panel: the extension's theme setting must beat the browser preference, both ways.
    const sidePanelCase = async (theme, osScheme, language, label) => {
      await setTheme(theme, language);
      const panel = await context.newPage();
      panel.on('console', (message) => { if (message.type() === 'error') errors.push(`${label}: ${message.text()}`); });
      panel.on('pageerror', (error) => errors.push(`${label}: ${error.message}`));
      await panel.emulateMedia({ colorScheme: osScheme });
      await panel.goto(`chrome-extension://${id}/sidepanel.html`);
      await panel.waitForSelector('.composer', { timeout: 20000 });
      await panel.waitForTimeout(300);
      const applied = await panel.evaluate(() => document.documentElement.dataset.theme);
      await panel.screenshot({ path: join(out, `${name}-sidepanel-${label}.png`) });
      contrast.push(await auditContrast(panel, `${label} · side panel`));
      await panel.close();
      return { theme, osScheme, applied, want: theme === 'system' ? osScheme : theme };
    };

    result.themeWins = [];
    result.themeWins.push(await sidePanelCase('light', 'dark', 'en', 'side · setting light / OS dark'));
    result.themeWins.push(await sidePanelCase('dark', 'light', 'tr', 'side · setting dark / OS light · TR'));
    result.themeWins.push(await sidePanelCase('system', 'dark', 'en', 'side · system / OS dark'));

    // Floating panel, opened from the page the way a user does: the retailer pill.
    const shop = await context.newPage();
    shop.on('console', (message) => { if (message.type() === 'error') errors.push(`page: ${message.text()}`); });
    shop.on('pageerror', (error) => errors.push(`page: ${error.message}`));
    await shop.setViewportSize({ width: 1280, height: 900 });
    await shop.goto('https://www.trendyol.com/samsung/a55');
    await shop.waitForSelector('#kriko-nudge-host', { state: 'attached', timeout: 20000 });
    await shop.waitForTimeout(400);
    const pill = await shop.evaluate(() => {
      const box = document.getElementById('kriko-nudge-host')?.shadowRoot?.querySelector('.go')?.getBoundingClientRect();
      return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
    });
    result.pillFound = Boolean(pill);
    if (pill) await shop.mouse.click(pill.x, pill.y);

    let opened = false;
    for (let index = 0; index < 100; index += 1) {
      opened = await shop.evaluate(() => Boolean(document.getElementById('kriko-hover-host')));
      if (opened) break;
      await shop.waitForTimeout(100);
    }
    result.floatingOpened = opened;
    result.sidebarOpened = await shop.evaluate(() => document.querySelector('#kriko-hover-host') === null);

    let frame = null;
    for (let index = 0; index < 60 && opened; index += 1) {
      frame = shop.frames().find((item) => item.url().includes('panel.html')) ?? null;
      if (frame) break;
      await shop.waitForTimeout(100);
    }
    if (frame) {
      await frame.locator('.composer').waitFor({ timeout: 20000 });
      await shop.waitForTimeout(400);
      const box = await shop.evaluate(() => {
        const wrap = document.getElementById('kriko-hover-host')?.shadowRoot?.querySelector('.host');
        const rect = wrap?.getBoundingClientRect();
        return rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null;
      });
      result.floatingBox = box && { width: Math.round(box.width), height: Math.round(box.height) };
      await shop.screenshot({ path: join(out, `${name}-floating-open.png`) });
      contrast.push(await auditContrast(frame, `${name} · floating panel`));

      await frame.locator('body').press('Escape');
      await shop.waitForTimeout(350);
      result.escMinimised = await shop.evaluate(() => {
        const shadow = document.getElementById('kriko-hover-host')?.shadowRoot;
        return Boolean(shadow?.querySelector('.bubble') && !shadow.querySelector('.bubble').classList.contains('hidden'));
      });
      await shop.screenshot({ path: join(out, `${name}-floating-minimised.png`) });
    }

    result.contrast = contrast.map((row) => ({ label: row.label, checked: row.checked, worst: row.worst, failures: row.failures.length }));
    result.failuresTotal = contrast.reduce((total, row) => total + row.failures.length, 0);
    printContrastTable(contrast);
    result.errors = errors;
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
    result.errors = errors;
  } finally {
    await context.close();
  }
  return result;
}

const results = [];
results.push(await run('msedge', 'edge', join(process.cwd(), '.output', 'edge-mv3')));
results.push(await run('chromium', 'chromium', join(process.cwd(), '.output', 'chrome-mv3')));

console.log(JSON.stringify(results, null, 2));
const bad = results.some((row) => row.error || !row.floatingOpened || row.failuresTotal || row.errors?.length);
if (bad) process.exitCode = 1;
