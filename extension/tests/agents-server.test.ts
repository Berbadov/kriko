// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createFramer, encodeMessage, handleMessage } from '../native-host/native.mjs';
import { allowedOrigins, checkRequest, loadToken, startServer, tokenFile } from '../native-host/server.mjs';

const CLIENT_HOST = 'localhost';
const EXTENSION = 'cnhgkcpppfgemmlbjldfnjmaniojengl';
const DOWNLOAD = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const token = 't'.repeat(43);
let home = '';
let server: Awaited<ReturnType<typeof startServer>>;
let configPath = '';

async function call(path: string, init: RequestInit = {}, headers: Record<string, string> = {}) {
  return fetch(`http://${CLIENT_HOST}:${server.port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: `chrome-extension://${EXTENSION}`, authorization: `Bearer ${token}`, ...headers },
    ...init,
  });
}
function eventsOf(text: string): Array<Record<string, any>> {
  return text.split('\n\n').filter(Boolean).map((chunk) => JSON.parse(chunk.replace(/^data: /, '')));
}

describe('agent HTTP bridge', () => {
  beforeAll(async () => {
    home = mkdtempSync(join(tmpdir(), 'kriko-agents-test-'));
    mkdirSync(join(home, '.kriko'), { recursive: true });
    configPath = join(home, '.kriko', 'agents.config.json');
    writeFileSync(configPath, JSON.stringify({ origins: [`chrome-extension://${EXTENSION}`] }));
    server = await startServer({
      port: 0,
      token,
      configFile: configPath,
      runner: async (agent: string, request: { prompt: string }, onEvent: (kind: string, text: string) => void) => {
        onEvent('text', `echo:${request.prompt}`);
        return agent === 'codex' ? { ok: false, error: 'Sign in again.' } : { ok: true, text: `answer for ${agent}` };
      },
    });
  });

  afterAll(async () => {
    await server.close();
    rmSync(home, { recursive: true, force: true });
  });

  it('answers ping only for the pinned extension origin and token', async () => {
    const ok = await call('/v1/ping', { method: 'GET' });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, host: 'kriko-agents' });
    expect((await call('/v1/ping', { method: 'GET' }, { origin: `chrome-extension://${DOWNLOAD}` })).status).toBe(403);
    expect((await call('/v1/ping', { method: 'GET' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('/v1/ping', { method: 'GET' }, { origin: 'null' })).status).toBe(403);
    expect((await call('/v1/ping', { method: 'GET' }, { authorization: 'Bearer wrong' })).status).toBe(401);
    expect((await call('/v1/ping', { method: 'GET' }, { authorization: '' })).status).toBe(401);
    expect(ok.headers.get('access-control-allow-origin')).toBe(`chrome-extension://${EXTENSION}`);
  });

  it('refuses a rebound Host header on the wire and another extension origin', async () => {
    const raw = await new Promise<string>((resolve) => {
      const socket = connect({ host: CLIENT_HOST, port: server.port }, () => {
        socket.write('GET /v1/ping HTTP/1.1\r\nHost: evil.example\r\nOrigin: chrome-extension://' + EXTENSION + '\r\nAuthorization: Bearer ' + token + '\r\nConnection: close\r\n\r\n');
      });
      let text = '';
      socket.on('data', (chunk) => { text += chunk; });
      socket.on('end', () => resolve(text));
      socket.on('error', () => resolve(text));
    });
    expect(raw).toContain('403');
    expect(raw).toContain('Host not allowed');
    const port = server.port;
    const chrome = `chrome-extension://${EXTENSION}`;
    const firefox = `moz-extension://${EXTENSION}`;
    const options = { allowedOrigins: allowedOrigins([EXTENSION], port), port };
    expect(checkRequest({ host: `127.0.0.1:${port}`, origin: chrome, authorization: `Bearer ${token}` }, token, options).ok).toBe(true);
    expect(checkRequest({ host: `localhost:${port}`, origin: firefox, authorization: `Bearer ${token}` }, token, options).ok).toBe(true);
    const other = { allowedOrigins: allowedOrigins([DOWNLOAD], port), port };
    expect(checkRequest({ host: `127.0.0.1:${port}`, origin: chrome, authorization: `Bearer ${token}` }, token, other)).toMatchObject({ ok: false, status: 403 });
    expect(checkRequest({ host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:3000`, authorization: `Bearer ${token}` }, token, options)).toMatchObject({ ok: false, status: 403 });
  });

  it('lists what is installed', async () => {
    const response = await call('/v1/agents', { method: 'GET' });
    const body = await response.json();
    expect(body.agents.map((agent: { agent: string }) => agent.agent)).toEqual(['claude', 'codex', 'vibe']);
  });

  it('streams a run as server-sent events and ends with a result', async () => {
    const response = await call('/v1/run', { body: JSON.stringify({ type: 'run', agent: 'claude', prompt: 'hello' }) });
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const events = eventsOf(await response.text());
    expect(events[0]).toMatchObject({ type: 'event', kind: 'status' });
    expect(events.some((item) => item.kind === 'text' && item.text === 'echo:hello')).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'result', ok: true, text: 'answer for claude' });
  });

  it('surfaces an agent failure instead of hanging', async () => {
    const response = await call('/v1/run', { body: JSON.stringify({ type: 'run', agent: 'codex', prompt: 'hi' }) });
    const events = eventsOf(await response.text());
    expect(events.at(-1)).toMatchObject({ type: 'result', ok: false, error: 'Sign in again.' });
  });

  it('rejects invalid messages, bodies and routes', async () => {
    expect((await call('/v1/run', { body: JSON.stringify({ type: 'run', agent: 'sh', prompt: 'rm -rf /' }) })).status).toBe(400);
    expect((await call('/v1/run', { body: '{not json' })).status).toBe(400);
    expect((await call('/v1/exec', { body: '{}' })).status).toBe(404);
    const preflight = await call('/v1/ping', { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe(`chrome-extension://${EXTENSION}`);
    const foreign = await fetch(`http://${CLIENT_HOST}:${server.port}/v1/ping`, { method: 'OPTIONS', headers: { origin: `chrome-extension://${DOWNLOAD}` } });
    expect(foreign.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('pairs a new extension origin with the right token only', async () => {
    const pairingOrigin = `chrome-extension://${DOWNLOAD}`;
    const pair = (body: unknown, origin: string) => fetch(`http://${CLIENT_HOST}:${server.port}/v1/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify(body),
    });
    expect((await pair({ token: 'wrong' }, pairingOrigin)).status).toBe(401);
    expect((await pair({ token }, 'https://evil.example')).status).toBe(403);
    const ok = await pair({ token }, pairingOrigin);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, extensionId: DOWNLOAD });
    expect(JSON.parse(readFileSync(configPath, 'utf8')).origins).toEqual([`chrome-extension://${EXTENSION}`, pairingOrigin]);
    expect((await call('/v1/ping', { method: 'GET' }, { origin: pairingOrigin })).status).toBe(200);
  });

  it('creates a user-only token on first run and reuses it', async () => {
    const file = tokenFile(home);
    rmSync(file, { force: true });
    const first = await loadToken(file);
    expect(first).toHaveLength(43);
    expect(await loadToken(file)).toBe(first);
    expect(readFileSync(file, 'utf8').trim()).toBe(first);
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o077).toBe(0);
  });
});

describe('native messaging framing', () => {
  it('writes a little-endian u32 length before the JSON body, as Chrome and Firefox read it', () => {
    const frame = encodeMessage({ type: 'ping' });
    expect(frame.readUInt32LE(0)).toBe(Buffer.byteLength('{"type":"ping"}'));
    expect(frame.subarray(4).toString('utf8')).toBe('{"type":"ping"}');
  });

  it('reassembles messages split across chunks and several in one chunk', () => {
    const seen: unknown[] = [];
    const framer = createFramer((raw: string) => seen.push(JSON.parse(raw)));
    const stream = Buffer.concat([encodeMessage({ a: 1 }), encodeMessage({ b: 2 })]);
    framer(stream.subarray(0, 3));
    framer(stream.subarray(3, 11));
    framer(stream.subarray(11));
    expect(seen).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it('refuses an oversized frame', () => {
    const header = Buffer.alloc(4);
    header.writeUInt32LE(2 * 1024 * 1024, 0);
    expect(() => createFramer(() => undefined)(header)).toThrow();
  });

  it('answers ping, reports an unknown agent and bad JSON without throwing', async () => {
    const sent: any[] = [];
    const running = new Map();
    const runner = async () => ({ ok: true, text: 'fine' });
    await handleMessage('{"type":"ping"}', (value: unknown) => sent.push(value), running);
    await handleMessage('{"type":"run","agent":"rm","prompt":"x"}', (value: unknown) => sent.push(value), running);
    await handleMessage('not json', (value: unknown) => sent.push(value), running);
    await handleMessage('{"type":"run","id":"r1","agent":"claude","prompt":"x"}', (value: unknown) => sent.push(value), running, runner as any);
    expect(sent[0]).toMatchObject({ type: 'pong', protocol: 1 });
    expect(sent[1].error).toContain('agent must be one of');
    expect(sent[2]).toEqual({ type: 'error', error: 'Message must be JSON.' });
    expect(sent.at(-1)).toMatchObject({ type: 'result', id: 'r1', ok: true, text: 'fine' });
  });
});
