import { describe, expect, it, vi } from 'vitest';

import { createWebAiMessageListener } from '../entrypoints/webai.content';

describe('webai content message listener', () => {
  it('keeps the channel open and replies for a valid ask message', async () => {
    const runAsk = vi.fn(async () => ({ ok: true as const, text: 'Verified answer.' }));
    const sendResponse = vi.fn();
    const listener = createWebAiMessageListener(() => true, runAsk);

    const keepOpen = listener(
      { type: 'kriko:webai', op: 'ask', prompt: 'Is this safe?', system: 'Be concise.', timeoutMs: 5000 },
      {},
      sendResponse,
    );

    expect(keepOpen).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(runAsk).toHaveBeenCalledTimes(1);
    expect(sendResponse).toHaveBeenCalledWith({ ok: true, text: 'Verified answer.' });
  });

  it('returns undefined for unrelated or malformed messages', () => {
    const runAsk = vi.fn();
    const sendResponse = vi.fn();
    const listener = createWebAiMessageListener(() => true, runAsk);

    expect(listener({ type: 'ping' }, {}, sendResponse)).toBeUndefined();
    expect(listener({ type: 'kriko:webai', op: 'ask', prompt: '   ' }, {}, sendResponse)).toBeUndefined();
    expect(listener({ type: 'kriko:webai', op: 'ask', prompt: 'x'.repeat(20_001) }, {}, sendResponse)).toBeUndefined();
    expect(listener(null, {}, sendResponse)).toBeUndefined();
    expect(runAsk).not.toHaveBeenCalled();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('ignores messages when the content script context is invalidated', () => {
    const runAsk = vi.fn();
    const sendResponse = vi.fn();
    const listener = createWebAiMessageListener(() => false, runAsk);

    expect(listener({ type: 'kriko:webai', op: 'ask', prompt: 'Hello' }, {}, sendResponse)).toBeUndefined();
    expect(runAsk).not.toHaveBeenCalled();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('responds with an error payload when ask rejects', async () => {
    const runAsk = vi.fn(async () => {
      throw new Error('DOM changed');
    });
    const sendResponse = vi.fn();
    const listener = createWebAiMessageListener(() => true, runAsk);

    expect(listener({ type: 'kriko:webai', op: 'ask', prompt: 'Check this' }, {}, sendResponse)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sendResponse).toHaveBeenCalledWith({
      ok: false,
      reason: 'unreachable',
      error: 'The chat page failed to answer.',
    });
  });
});
