import { defineContentScript } from 'wxt/utils/define-content-script';

import type { WebAiAnswer, WebAiAsk } from '../src/lib/messaging';
import { normalizeReply, replyTextOf, siteOf, stableReply, WEB_AI_SELECTORS, type WebAiSelectors } from '../src/webai/selectors';

function isAsk(raw: unknown): raw is WebAiAsk {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return value.type === 'kriko:webai' && value.op === 'ask' && typeof value.prompt === 'string' && value.prompt.trim().length > 0 && value.prompt.length <= 20_000;
}

function composerOf(selectors: WebAiSelectors): HTMLElement | null {
  return document.querySelector<HTMLElement>(selectors.composer);
}

function fillComposer(composer: HTMLElement, prompt: string): boolean {
  composer.focus();
  if (composer instanceof HTMLTextAreaElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    setter?.call(composer, prompt);
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    return composer.value === prompt;
  }
  const range = document.createRange();
  range.selectNodeContents(composer);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  const inserted = document.execCommand('insertText', false, prompt);
  if (!inserted || (composer.textContent ?? '').trim() !== prompt.trim()) {
    composer.textContent = prompt;
    composer.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: prompt }));
  }
  const filled = (composer.textContent ?? '').trim();
  return filled.length > 0 && filled === prompt.trim();
}

function pressEnter(composer: HTMLElement): void {
  for (const type of ['keydown', 'keypress', 'keyup']) {
    composer.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  }
}

async function ask(message: WebAiAsk): Promise<WebAiAnswer> {
  const site = siteOf(location.hostname);
  if (!site) return { ok: false, reason: 'unreachable', error: 'This page is not a supported chat site.' };
  const selectors = WEB_AI_SELECTORS[site];
  const composer = composerOf(selectors);
  if (!composer) return { ok: false, reason: 'unreachable', error: 'The message box was not found. Sign in on this tab and open a new chat.' };
  const before = replyTextOf(document, selectors);
  const lastBefore = before.at(-1) ?? '';
  const prompt = message.system ? `${message.system}\n\n${message.prompt}` : message.prompt;
  if (!fillComposer(composer, prompt)) return { ok: false, reason: 'unreachable', error: 'The message box did not accept the question.' };
  await new Promise((resolve) => setTimeout(resolve, 120));
  const send = document.querySelector<HTMLElement>(selectors.send);
  const sent = Boolean(send && !(send as HTMLButtonElement).disabled);
  if (sent) send!.click();
  else pressEnter(composer);

  const deadline = Date.now() + Math.min(message.timeoutMs || 120_000, 180_000);
  let started = false;
  const history: string[] = [];
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 800));
    const busy = Boolean(document.querySelector(selectors.busy));
    const current = replyTextOf(document, selectors).at(-1) ?? '';
    if (current && current !== lastBefore) started = true;
    if (!started) continue;
    if (!busy) {
      history.push(current);
      if (stableReply(history, current)) return { ok: true, text: normalizeReply(current) };
    } else {
      history.length = 0;
    }
  }
  const last = replyTextOf(document, selectors).at(-1) ?? '';
  return last && last !== lastBefore
    ? { ok: true, text: normalizeReply(last) }
    : { ok: false, reason: 'unreachable', error: 'No reply appeared. The site may have changed its layout or the chat needs a sign-in.' };
}

export function createWebAiMessageListener(isValid: () => boolean, runAsk: (message: WebAiAsk) => Promise<WebAiAnswer> = ask) {
  return (raw: unknown, _sender: unknown, sendResponse: (reply: WebAiAnswer) => void): boolean | undefined => {
    if (!isValid() || !isAsk(raw)) return undefined;
    void runAsk(raw)
      .then(sendResponse, () => sendResponse({ ok: false, reason: 'unreachable', error: 'The chat page failed to answer.' }));
    return true;
  };
}

export default defineContentScript({
  matches: ['https://gemini.google.com/*', 'https://claude.ai/*', 'https://chatgpt.com/*'],
  registration: 'runtime',
  runAt: 'document_idle',
  main(ctx) {
    const marker = document.documentElement;
    if (marker.dataset.krikoWebAi) return;
    marker.dataset.krikoWebAi = '1';
    const callbackListener = createWebAiMessageListener(() => ctx.isValid);
    const nativeChrome = (globalThis as unknown as {
      chrome?: { runtime?: { onMessage?: { addListener(fn: typeof callbackListener): void; removeListener?(fn: typeof callbackListener): void } } };
    }).chrome;
    if (nativeChrome?.runtime?.onMessage) {
      nativeChrome.runtime.onMessage.addListener(callbackListener);
      ctx.onInvalidated(() => {
        nativeChrome.runtime?.onMessage?.removeListener?.(callbackListener);
        delete marker.dataset.krikoWebAi;
      });
      return;
    }
    const promiseListener = (raw: unknown) => {
      if (!ctx.isValid || !isAsk(raw)) return undefined;
      return ask(raw);
    };
    browser.runtime.onMessage.addListener(promiseListener);
    ctx.onInvalidated(() => {
      browser.runtime.onMessage.removeListener(promiseListener);
      delete marker.dataset.krikoWebAi;
    });
  },
});
