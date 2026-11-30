import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { event, parseMessage, result } from './protocol.mjs';
import { detect, runAgent } from './runner.mjs';

export const SERVER_HOST = '127.0.0.1';
export const SERVER_PORT = 8787;
export const MAX_BODY_BYTES = 512 * 1024;

export function krikoHome(home = homedir()) {
  return join(home, '.kriko');
}

export function tokenFile(home = homedir()) {
  return join(krikoHome(home), 'agents.token');
}

export function configFile(home = homedir()) {
  return join(krikoHome(home), 'agents.config.json');
}

export async function loadToken(file = tokenFile()) {
  try {
    const token = (await readFile(file, 'utf8')).trim();
    if (token.length >= 32) return token;
  } catch {
    // Generated below on first run.
  }
  const token = randomBytes(32).toString('base64url');
  await mkdir(join(file, '..'), { recursive: true, mode: 0o700 });
  await writeFile(file, `${token}\n`, { mode: 0o600 });
  await chmod(file, 0o600).catch(() => undefined);
  return token;
}

export async function loadConfig(file = configFile()) {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    const origins = Array.isArray(parsed?.origins) ? parsed.origins.filter((origin) => typeof origin === 'string' && /^(chrome|moz)-extension:\/\/[a-p]{32}$/.test(origin)) : [];
    return { origins, file };
  } catch {
    return { origins: [], file };
  }
}

export async function saveConfig(file, origins) {
  await mkdir(krikoHome(), { recursive: true, mode: 0o700 });
  await writeFile(file, `${JSON.stringify({ origins }, null, 2)}\n`, { mode: 0o600 });
}

export function allowedOrigins(extensionIds, port = SERVER_PORT) {
  const origins = new Set([`http://127.0.0.1:${port}`]);
  for (const id of extensionIds) {
    origins.add(`chrome-extension://${id}`);
    origins.add(`moz-extension://${id}`);
  }
  return [...origins];
}

export function originOk(headers, port) {
  const host = String(headers.host ?? '').toLowerCase();
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) return false;
  try {
    const origin = new URL(String(headers.origin ?? ''));
    return (origin.protocol === 'chrome-extension:' || origin.protocol === 'moz-extension:') && /^[a-p]{32}$/.test(origin.hostname);
  } catch {
    return false;
  }
}

function tokenMatches(given, expected) {
  if (typeof given !== 'string' || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export function checkRequest(headers, expected, options = {}) {
  const port = options.port ?? SERVER_PORT;
  const host = String(headers.host ?? '').toLowerCase();
  const trustedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!trustedHosts.includes(host)) return { ok: false, status: 403, error: 'Host not allowed.' };
  const origin = headers.origin;
  const originPort = typeof origin === 'string' ? (() => {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol === 'chrome-extension:' || parsed.protocol === 'moz-extension:') return String(port);
      return parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    } catch {
      return '';
    }
  })() : '';
  if (originPort !== String(port) || !(options.allowedOrigins ?? []).includes(origin)) {
    return { ok: false, status: 403, error: 'Origin not allowed. Pair the extension with the Kriko agent host first.' };
  }
  const header = headers.authorization;
  const bearer = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!tokenMatches(bearer, expected)) return { ok: false, status: 401, error: 'Missing or wrong token.' };
  return { ok: true, origin };
}

function cors(origin) {
  if (!origin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  };
}

function sendJson(response, status, payload, origin) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin) });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return { ok: false, error: 'Request body too large.' };
    chunks.push(chunk);
  }
  try {
    return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
  } catch {
    return { ok: false, error: 'Request body must be JSON.' };
  }
}

export async function startServer(options = {}) {
  const token = options.token ?? await loadToken(options.tokenFile);
  const config = options.extensionIds ? { origins: [] } : await loadConfig(options.configFile);
  const port = options.port ?? SERVER_PORT;
  for (const id of options.extensionIds ?? []) config.origins.push(`chrome-extension://${id}`, `moz-extension://${id}`);
  const running = new Map();
  let bound = port;
  const gate = (request) => checkRequest(request.headers, token, { allowedOrigins: [...allowedOrigins([], bound), ...config.origins], port: bound });
  const runner = options.runner ?? runAgent;

  const pair = async (request, response) => {
    if (!originOk(request.headers, bound)) {
      sendJson(response, 403, { ok: false, error: 'Pairing needs the extension page that is calling it.' });
      return;
    }
    const body = await readJson(request);
    if (!body.ok) {
      sendJson(response, 400, { ok: false, error: body.error });
      return;
    }
    const candidate = body.value && typeof body.value.token === 'string' ? body.value.token.trim() : '';
    if (!tokenMatches(candidate, token)) {
      sendJson(response, 401, { ok: false, error: 'Wrong token. Copy it from ~/.kriko/agents.token.' });
      return;
    }
    const origin = String(request.headers.origin);
    if (!config.origins.includes(origin)) {
      const file = options.configFile ?? configFile();
      await saveConfig(file, [...config.origins, origin].slice(-8));
      config.origins.push(origin);
    }
    sendJson(response, 200, { ok: true, extensionId: new URL(origin).hostname, ...(await detect()) }, origin);
  };

  const server = createServer(async (request, response) => {
    try {
      await handle(request, response);
    } catch {
      sendJson(response, 500, { ok: false, error: 'The agent host failed.' });
    }
  });
  const handle = async (request, response) => {
    const url = new URL(request.url ?? '/', `http://127.0.0.1:${bound}`);
    if (request.method === 'OPTIONS' && originOk(request.headers, bound)) {
      const origin = String(request.headers.origin);
      response.writeHead(204, cors(config.origins.includes(origin) ? origin : undefined));
      response.end();
      return;
    }
    if (request.method === 'POST' && url.pathname === '/v1/pair') {
      await pair(request, response);
      return;
    }
    const checked = gate(request);
    if (!checked.ok) {
      sendJson(response, checked.status, { ok: false, error: checked.error });
      return;
    }
    if (request.method === 'OPTIONS') {
      response.writeHead(204, cors(checked.origin));
      response.end();
      return;
    }
    if (request.method === 'GET' && (url.pathname === '/v1/ping' || url.pathname === '/v1/agents')) {
      if (url.pathname === '/v1/ping') {
        sendJson(response, 200, { ok: true, host: 'kriko-agents', protocol: 1 }, checked.origin);
        return;
      }
      sendJson(response, 200, { ok: true, ...(await detect()) }, checked.origin);
      return;
    }
    if (request.method !== 'POST' || (url.pathname !== '/v1/run' && url.pathname !== '/v1/cancel')) {
      sendJson(response, 404, { ok: false, error: 'Not found.' }, checked.origin);
      return;
    }
    const body = await readJson(request);
    if (!body.ok) {
      sendJson(response, 400, { ok: false, error: body.error }, checked.origin);
      return;
    }
    const parsed = parseMessage({ ...body.value, id: url.pathname === '/v1/cancel' ? body.value.id : randomUUID() });
    if (!parsed.ok) {
      sendJson(response, 400, { ok: false, error: parsed.error }, checked.origin);
      return;
    }
    if (parsed.message.type === 'cancel') {
      running.get(parsed.message.id)?.abort();
      sendJson(response, 200, { ok: true }, checked.origin);
      return;
    }
    const id = parsed.message.id;
    const controller = new AbortController();
    running.set(id, controller);
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      ...cors(checked.origin),
      'X-Accel-Buffering': 'no',
    });
    const write = (payload) => {
      if (!response.writableEnded) response.write(`data: ${JSON.stringify(payload)}\n\n`);
    };
    write(event(id, 'status', 'Starting.'));
    try {
      const outcome = await runner(parsed.message.agent, parsed.message, (kind, text) => write(event(id, kind, text)), controller.signal);
      write(result(id, outcome));
    } catch (error) {
      write(result(id, { ok: false, error: error instanceof Error ? error.message : 'The agent failed.' }));
    } finally {
      running.delete(id);
      response.end();
    }
  };

  await new Promise((resolve) => server.listen(port, SERVER_HOST, resolve));
  const address = server.address();
  if (address && typeof address === 'object') bound = address.port;
  return {
    port: bound,
    token,
    origins: config.origins,
    close: () => new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    }),
  };
}
