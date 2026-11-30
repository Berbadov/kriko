import { describe, expect, it } from 'vitest';

import { AGENT_IDS, NATIVE_HOST_NAME, event, parseMessage, result } from '../native-host/protocol.mjs';

describe('native host protocol', () => {
  it('pins the host name the extension connects to', () => {
    expect(NATIVE_HOST_NAME).toBe('cc.kriko.agents');
    expect(AGENT_IDS).toEqual(['claude', 'codex', 'vibe']);
  });

  it('accepts the four message types and nothing else', () => {
    expect(parseMessage({ type: 'ping' })).toEqual({ ok: true, message: { type: 'ping' } });
    expect(parseMessage({ type: 'list' })).toEqual({ ok: true, message: { type: 'list' } });
    expect(parseMessage({ type: 'run', id: 'r1', agent: 'claude', prompt: 'hi' }).ok).toBe(true);
    expect(parseMessage({ type: 'cancel', id: 'r1' }).ok).toBe(true);
  });

  it('rejects malformed, unknown and out-of-range messages', () => {
    for (const raw of [null, 'run', [], { type: 'exec', command: 'rm -rf /' }, { type: 'run', agent: 'bash', prompt: 'x' }, { type: 'run', agent: 'claude', prompt: '' }]) {
      const parsed = parseMessage(raw);
      expect(parsed.ok).toBe(false);
      expect(!parsed.ok && typeof parsed.error).toBe('string');
    }
    expect(parseMessage({ type: 'run', agent: 'claude', prompt: 'x', timeoutMs: 10_000_000 }).ok).toBe(false);
    expect(parseMessage({ type: 'cancel' }).ok).toBe(false);
  });

  it('trims prompts and caps sizes', () => {
    const parsed = parseMessage({ type: 'run', id: 'r', agent: 'codex', prompt: `  ${'a'.repeat(60_001)}  ` });
    expect(parsed.ok).toBe(false);
    const small = parseMessage({ type: 'run', id: 'r', agent: 'codex', prompt: '  question ', system: ' sys ' });
    expect(small.ok && small.message).toMatchObject({ id: 'r', agent: 'codex', prompt: 'question', system: 'sys', model: '' });
  });

  it('shapes stream events and final results', () => {
    expect(event('r1', 'text', 'hello')).toEqual({ type: 'event', id: 'r1', kind: 'text', text: 'hello' });
    expect(result('r1', { ok: true, text: 'done' })).toEqual({ type: 'result', id: 'r1', ok: true, text: 'done' });
  });
});
