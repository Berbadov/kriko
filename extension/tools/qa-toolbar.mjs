/**
 * Toolbar-click proof in real Microsoft Edge: the edge-mv3 build is loaded, its
 * Kriko button is pinned to the toolbar in the test profile, and the button is
 * clicked with real mouse input. The floating panel must appear in the page and
 * no browser sidebar may open. Windows only. Screenshots go to .qa/.
 *
 *   bun run build:edge && bun tools/qa-toolbar.mjs
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

import { auditContrast } from './contrast.mjs';

const dist = join(process.cwd(), '.output', 'edge-mv3');
const out = join(process.cwd(), '.qa');
const profile = join(out, 'toolbar-profile');
mkdirSync(out, { recursive: true });

const launch = () => chromium.launchPersistentContext(profile, {
  channel: 'msedge',
  headless: false,
  viewport: { width: 1280, height: 900 },
  args: [
    `--disable-extensions-except=${dist}`,
    `--load-extension=${dist}`,
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

const result = {};
const settings = {
  firstRun: false, language: 'en', currency: 'TRY', gateway: 'https://api.kriko.cc', surface: 'hover', theme: 'light',
  route: 'own',
  own: { provider: 'openai', apiKey: 'sk-test', model: 'gpt-5-mini', baseUrl: '' },
  search: { provider: 'brave', apiKey: 'brave-test', backup: 'kriko', backupApiKey: '' },
  nudge: { global: true, sitesOff: [], anySite: false },
  notifications: false, telemetry: { usage: false, content: false }, ads: { publisherId: '' },
};

// First launch creates the profile and reveals the extension id; then pin it.
let context = await launch();
let worker = context.serviceWorkers()[0];
if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 30000 });
const id = new URL(worker.url()).host;
result.extensionId = id;
await context.close();

const preferences = join(profile, 'Default', 'Preferences');
if (!existsSync(preferences)) throw new Error('Edge did not write a profile Preferences file');
const prefs = JSON.parse(readFileSync(preferences, 'utf8'));
prefs.extensions = { ...(prefs.extensions ?? {}), toolbar: [id], pinned_extensions: [id] };
writeFileSync(preferences, JSON.stringify(prefs));

context = await launch();
try {
  worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 30000 });
  result.sidePanelInManifest = await worker.evaluate(() => Boolean(chrome.runtime.getManifest().side_panel));

  await context.route('https://example.com/**', (route) => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><head><title>Kriko toolbar test</title></head><body><h1>Samsung Galaxy A55 128 GB</h1><p>18999 TRY</p></body></html>',
  }));
  const page = await context.newPage();
  await page.goto('https://example.com/toolbar-test');
  await page.bringToFront();
  await page.waitForTimeout(900);

  const setup = await context.newPage();
  await setup.goto(`chrome-extension://${id}/sidepanel.html`);
  await setup.evaluate(async (value) => chrome.storage.local.set({ 'kriko.settings.v1': value }), settings);
  await setup.close();

  const script = join(process.cwd(), 'tools', 'toolbar-click.ps1');
  const shot = join(out, 'edge-toolbar-click-desktop.png');
  const isOpen = () => page.evaluate(() => Boolean(document.getElementById('kriko-hover-host')));
  let opened = false;
  result.attempts = 0;
  // A click can land before Edge has focus; retry only while the panel is still closed.
  await page.waitForTimeout(1500);
  while (!opened && result.attempts < 5) {
    result.attempts += 1;
    try {
      result.clickLog = execFileSync('powershell', [
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script,
        '-Title', 'Kriko toolbar test', '-Shot', shot,
      ], { encoding: 'utf8', timeout: 120000 }).trim().split(/\r?\n/);
    } catch (error) {
      result.clickLog = String(error.stdout ?? '').trim().split(/\r?\n/);
      throw error;
    }
    for (let index = 0; index < 40 && !opened; index += 1) {
      opened = await isOpen();
      if (!opened) await page.waitForTimeout(150);
    }
    result.attemptLog = [...(result.attemptLog ?? []), { attempt: result.attempts, opened }];
  }
  result.floatingPanelOpened = opened;
  result.openPages = context.pages().map((item) => item.url());
  result.floatingPanelSize = await page.evaluate(() => {
    const wrap = document.getElementById('kriko-hover-host')?.shadowRoot?.querySelector('.host');
    const box = wrap?.getBoundingClientRect();
    return box ? { width: Math.round(box.width), height: Math.round(box.height) } : null;
  });
  const frame = await (async () => {
    for (let index = 0; index < 150; index += 1) {
      const found = page.frames().find((item) => item.url().includes('panel.html'));
      if (found && await found.locator('.composer').count()) return found;
      await page.waitForTimeout(150);
    }
    return page.frames().find((item) => item.url().includes('panel.html')) ?? null;
  })();
  result.panelRendered = Boolean(frame && await frame.locator('.composer').count());
  await page.waitForTimeout(600);
  execFileSync('powershell', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(process.cwd(), 'tools', 'toolbar-click.ps1'),
    '-Title', 'Kriko toolbar test', '-Shot', join(out, 'edge-toolbar-click-desktop.png'), '-CaptureOnly',
  ], { encoding: 'utf8', timeout: 60000 });
  if (frame) {
    result.panelContrast = await auditContrast(frame, 'edge toolbar · floating panel · EN light');
    result.panelContrast = { checked: result.panelContrast.checked, failures: result.panelContrast.failures.length, worst: result.panelContrast.worst };
  }
  result.panelFrameUrl = frame?.url() ?? null;
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'edge-toolbar-click-page.png') });
  result.screenshots = ['edge-toolbar-click-page.png', 'edge-toolbar-click-desktop.png'];
} catch (error) {
  result.error = error instanceof Error ? error.message : String(error);
} finally {
  await context.close();
}

console.log(JSON.stringify(result, null, 2));
if (result.error || !result.floatingPanelOpened) process.exitCode = 1;
