/**
 * Real end-to-end check of the personal dev-seed build: NVIDIA Nemotron over
 * Linkup/Tavily. Prints latency and source hosts only, never key values.
 */

import { join } from 'node:path';
import { chromium } from 'playwright';

const dist = join(process.cwd(), '.output', 'chrome-mv3-dev-seed');
const out = join(process.cwd(), '.qa');
const context = await chromium.launchPersistentContext(join(out, `seed-profile-${Date.now()}`), {
  channel: 'chromium',
  headless: true,
  locale: 'tr-TR',
  viewport: { width: 420, height: 860 },
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, '--no-first-run'],
});
const errors = [];
let worker = context.serviceWorkers()[0];
if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
worker.on('console', (message) => {
  if (message.type() === 'error') errors.push(`worker: ${message.text()}`);
});
const id = new URL(worker.url()).host;
const panel = await context.newPage();
panel.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
panel.on('pageerror', (error) => errors.push(error.message));
await panel.goto(`chrome-extension://${id}/sidepanel.html`);
await panel.waitForSelector('.firstrun', { timeout: 15000 });
await panel.screenshot({ path: join(out, '11-seed-first-run.png'), fullPage: true });
await panel.getByRole('button', { name: /Start|Başla/ }).click();
await panel.waitForSelector('.composer', { timeout: 15000 });
await panel.locator('.mode-trigger').click();
await panel.getByRole('option', { name: /Research|Araştır/ }).click();
await panel.getByRole('textbox').fill('Renault Megane 4 kronik sorunları neler?');
const started = Date.now();
await panel.getByRole('textbox').press('Enter');
await panel.waitForSelector('.answer-text', { timeout: 180_000 });
const latencyMs = Date.now() - started;
const answer = await panel.locator('.answer-text').innerText();
await panel.waitForTimeout(3000);
const hosts = await panel.locator('.source-host').allInnerTexts();
const debug = await panel.evaluate(async () => new Promise((resolve) => {
  const request = indexedDB.open('kriko');
  request.onsuccess = () => {
    const db = request.result;
    const tx = db.transaction('threads', 'readonly');
    const all = tx.objectStore('threads').getAll();
    all.onsuccess = () => {
      const rows = all.result.sort((a, b) => b.updatedAt - a.updatedAt);
      const last = rows[0]?.messages?.at(-1);
      resolve({ title: rows[0]?.title, steps: last?.steps?.map((step) => step.text), error: last?.error, sources: last?.sources?.length });
    };
    all.onerror = () => resolve(String(all.error));
  };
  request.onerror = () => resolve(String(request.error));
}));
await panel.screenshot({ path: join(out, '11-seed-answer.png'), fullPage: true });
console.log(JSON.stringify({
  latencyMs,
  answerChars: answer.length,
  answerStart: answer.slice(0, 500),
  sourceHosts: hosts,
  sourceCount: hosts.length,
  debug,
  errorText: await panel.locator('.error').allInnerTexts(),
  consoleErrors: errors,
}, null, 2));
await context.close();
