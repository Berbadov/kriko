import { randomUUID } from 'node:crypto';

import { event, MAX_MESSAGE_BYTES, parseMessage, PROTOCOL, result } from './protocol.mjs';
import { detect, runAgent } from './runner.mjs';

export const HEADER_BYTES = 4;
export const MAX_CONCURRENT_RUNS = 2;

export function encodeMessage(value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  const header = Buffer.alloc(HEADER_BYTES);
  header.writeUInt32LE(body.length, 0);
  return Buffer.concat([header, body]);
}

export function createFramer(onMessage) {
  let buffer = Buffer.alloc(0);
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= HEADER_BYTES) {
      const length = buffer.readUInt32LE(0);
      if (length === 0) {
        buffer = buffer.subarray(HEADER_BYTES);
        continue;
      }
      if (length > MAX_MESSAGE_BYTES) throw new Error('Message too large.');
      if (buffer.length < HEADER_BYTES + length) return;
      const body = buffer.subarray(HEADER_BYTES, HEADER_BYTES + length);
      buffer = buffer.subarray(HEADER_BYTES + length);
      onMessage(body.toString('utf8'));
    }
  };
}

export async function handleMessage(raw, send, running, runner = runAgent) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    send({ type: 'error', error: 'Message must be JSON.' });
    return;
  }
  const parsed = parseMessage(value);
  if (!parsed.ok) {
    send({ type: 'error', error: parsed.error });
    return;
  }
  const message = parsed.message;
  if (message.type === 'ping') {
    send({ type: 'pong', protocol: PROTOCOL, host: 'kriko-agents' });
    return;
  }
  if (message.type === 'list') {
    send({ type: 'list', ok: true, ...(await detect()) });
    return;
  }
  if (message.type === 'cancel') {
    running.get(message.id)?.abort();
    return;
  }
  if (running.size >= MAX_CONCURRENT_RUNS) {
    send(result(message.id, { ok: false, error: 'Two agent runs are already going. Wait for one to finish.' }));
    return;
  }
  const id = message.id || randomUUID();
  if (running.has(id)) {
    send(result(id, { ok: false, error: 'A run with this id is already active.' }));
    return;
  }
  const controller = new AbortController();
  running.set(id, controller);
  send(event(id, 'status', 'Starting.'));
  try {
    const outcome = await runner(message.agent, message, (kind, text) => send(event(id, kind, text)), controller.signal, id);
    send(result(id, { ...outcome, id }));
  } catch (error) {
    send(result(id, { ok: false, error: error instanceof Error ? error.message : 'The agent failed.', id }));
  } finally {
    running.delete(id);
  }
}

export function serveNativeMessaging(input = process.stdin, output = process.stdout, { idleMs = 30_000, runner = runAgent, onIdle } = {}) {
  const running = new Map();
  let busy = 0;
  const abortAll = () => {
    for (const controller of running.values()) controller.abort();
  };
  const send = (value) => {
    if (output.writableEnded || output.destroyed) return;
    let frame = encodeMessage(value);
    if (frame.length > MAX_MESSAGE_BYTES) {
      const fallback = value?.id
        ? result(value.id, { ok: false, error: 'The agent answer exceeded the native message size limit.' })
        : { type: 'error', error: 'Response exceeded the native message size limit.' };
      frame = encodeMessage(fallback);
      if (frame.length > MAX_MESSAGE_BYTES) return;
    }
    output.write(frame);
  };
  let idleTimer = null;
  const touch = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (busy === 0) onIdle?.();
    }, idleMs);
  };
  output.on('error', () => {
    abortAll();
    if (idleTimer) clearTimeout(idleTimer);
  });
  const framer = createFramer((raw) => {
    busy += 1;
    touch();
    void handleMessage(raw, send, running, runner).finally(() => {
      busy -= 1;
      touch();
    });
  });
  input.on('data', (chunk) => {
    try {
      framer(chunk);
    } catch {
      abortAll();
      onIdle?.();
    }
  });
  input.on('end', () => {
    abortAll();
    if (busy === 0) onIdle?.();
  });
  touch();
}
