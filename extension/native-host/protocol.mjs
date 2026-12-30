export const PROTOCOL = 1;
export const NATIVE_HOST_NAME = 'cc.kriko.agents';
export const MAX_MESSAGE_BYTES = 1024 * 1024;
export const MAX_PROMPT_CHARS = 60_000;

export const AGENT_IDS = ['claude', 'codex', 'vibe'];

export const AGENT_LABEL = {
  claude: 'Claude Code',
  codex: 'Codex CLI',
  vibe: 'Mistral Vibe',
};

const DEFAULTS = {
  ping: false,
  list: false,
  run: true,
  cancel: false,
};

function fail(error) {
  return { ok: false, error };
}

function validAgent(value) {
  if (typeof value !== 'string' || !AGENT_IDS.includes(value)) {
    return null;
  }
  return value;
}

function validText(value, max, floor = 1) {
  return typeof value === 'string' && value.trim().length >= floor && value.length <= max;
}

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,199}$/;

function parseRun(raw) {
  if (!validAgent(raw.agent)) return fail(`agent must be one of ${AGENT_IDS.join(', ')}`);
  if (!validText(raw.prompt, MAX_PROMPT_CHARS)) return fail('prompt must be a non-empty string');
  for (const field of ['system', 'model']) {
    const value = raw[field];
    if (value !== undefined && (typeof value !== 'string' || value.length > 2_000)) return fail(`${field} must be a short string`);
  }
  const model = typeof raw.model === 'string' ? raw.model.trim() : '';
  if (model && !MODEL_ID.test(model)) return fail('model contains unsupported characters');
  if (raw.timeoutMs !== undefined && !(Number.isInteger(raw.timeoutMs) && raw.timeoutMs > 0 && raw.timeoutMs <= 600_000)) {
    return fail('timeoutMs must be an integer between 1 and 600000');
  }
  return {
    ok: true,
    request: {
      agent: raw.agent,
      prompt: raw.prompt.trim(),
      system: typeof raw.system === 'string' ? raw.system.trim().slice(0, 2_000) : '',
      model,
      ...(raw.timeoutMs !== undefined ? { timeoutMs: raw.timeoutMs } : {}),
    },
  };
}

export function parseMessage(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('message must be a JSON object');
  const type = raw.type;
  if (type === 'ping') return { ok: true, message: { type: 'ping' } };
  if (type === 'list') return { ok: true, message: { type: 'list' } };
  if (type === 'run') {
    if (raw.id !== undefined && !validText(raw.id, 64)) return fail('id must be a short string');
    const run = parseRun(raw);
    return run.ok ? { ok: true, message: { type: 'run', id: raw.id ?? '', ...run.request } } : run;
  }
  if (type === 'cancel') {
    if (!validText(raw.id, 64)) return fail('cancel needs the id of a running request');
    return { ok: true, message: { type: 'cancel', id: raw.id } };
  }
  return fail(`unknown message type: ${typeof type === 'string' ? type.slice(0, 40) : typeof type}`);
}

export function allowsMessage(type) {
  return Object.hasOwn(DEFAULTS, type);
}

export function event(id, kind, text) {
  return { type: 'event', id, kind, text };
}

export function result(id, payload) {
  return { type: 'result', id, ...payload };
}
