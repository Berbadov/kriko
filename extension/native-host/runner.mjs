import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';

import { AGENT_LABEL } from './protocol.mjs';

export const DEFAULT_TIMEOUT_MS = 180_000;
export const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;

const WIN = process.platform === 'win32';

const ALLOWED_BINARIES = {
  claude: ['claude', 'claude.exe'],
  codex: ['codex', 'codex.exe'],
  vibe: ['vibe', 'vibe.exe'],
};

const AGENT_FLAGS = {
  claude: ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '', '--permission-mode', 'dontAsk', '--no-session-persistence', '--safe-mode', '--max-budget-usd', '0.50'],
  codex: ['exec', '--json', '--color', 'never', '-s', 'read-only', '--ephemeral', '--skip-git-repo-check', '-'],
  vibe: ['-p', '--output', 'streaming', '--agent', 'ask', '--disabled-tools', 'bash', '--disabled-tools', 'powershell', '--disabled-tools', 'git_bash', '--disabled-tools', 'write_file', '--disabled-tools', 'edit', '--disabled-tools', 'web_fetch', '--disabled-tools', 'web_search', '--disabled-tools', 'task', '--max-turns', '1', '--time-limit', '600'],
};

const MODEL_FLAGS = {
  claude: '--model',
  codex: '--model',
  vibe: '--model',
};

const SIGN_IN = {
  claude: 'Run `claude` in a terminal and sign in.',
  codex: 'Run `codex login` in a terminal.',
  vibe: 'Run `vibe --setup` in a terminal.',
};

export function explain(agent, error) {
  if (!/\b401\b|unauthori[sz]ed|not logged in|log ?in again|sign ?in again|invalid api key|api key (is )?missing/i.test(error)) return error;
  return `${AGENT_LABEL[agent]} is not signed in. ${SIGN_IN[agent]}`;
}

export function isAllowedAgent(agent) {
  return Object.hasOwn(AGENT_FLAGS, agent);
}

export function binaryFor(agent) {
  if (!isAllowedAgent(agent)) throw new Error(`Unknown agent: ${String(agent).slice(0, 40)}`);
  return WIN ? `${agent}.exe` : agent;
}

export function allowedCommands(agent) {
  return ALLOWED_BINARIES[agent] ?? [];
}

export function buildRun(agent, request) {
  if (!isAllowedAgent(agent)) throw new Error(`Unknown agent: ${String(agent).slice(0, 40)}`);
  const binary = binaryFor(agent);
  const args = [...AGENT_FLAGS[agent]];
  if (request.model) args.push(MODEL_FLAGS[agent], request.model);
  if (agent === 'claude') args.push(`--append-system-prompt=${request.system ?? ''}`);
  return { command: binary, args, stdin: agent === 'claude' ? request.prompt : `${request.system}\n\n${request.prompt}` };
}

function runCapture(binary, args, timeoutMs) {
  return new Promise((done) => {
    let child;
    try {
      child = spawn(binary, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch {
      done({ stdout: '', stderr: '', code: null, missing: true });
      return;
    }
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8').slice(0, 4_000); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8').slice(0, 4_000); });
    child.on('error', () => { clearTimeout(timer); done({ stdout, stderr, code: null, missing: true }); });
    child.on('close', (code) => { clearTimeout(timer); done({ stdout, stderr, code, missing: false }); });
  });
}

export async function runVersion(agent) {
  const { stdout, stderr, missing } = await runCapture(binaryFor(agent), ['--version'], 20_000);
  const line = `${stdout}\n${stderr}`.split(/\r?\n/).map((part) => part.trim()).find(Boolean) ?? '';
  return { agent, found: !missing, version: line.slice(0, 120) };
}

export async function detect() {
  const agents = await Promise.all(Object.keys(AGENT_LABEL).map(runVersion));
  return { agents };
}

function lineReader(onLine) {
  let buffer = '';
  return {
    push(chunk) {
      buffer += chunk;
      let index = buffer.indexOf('\n');
      while (index >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (line) onLine(line);
        index = buffer.indexOf('\n');
      }
    },
    flush() {
      const line = buffer.trim();
      buffer = '';
      if (line) onLine(line);
    },
  };
}

function textOf(content) {
  if (!Array.isArray(content)) return '';
  return content.filter((part) => part && part.type === 'text' && typeof part.text === 'string').map((part) => part.text).join('');
}

function parseClaudeLine(line, state) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return '';
  }
  if (!event || typeof event !== 'object') return '';
  if (event.type === 'stream_event' && event.event?.type === 'content_block_delta' && event.event.delta?.type === 'text_delta') {
    return typeof event.event.delta.text === 'string' ? event.event.delta.text : '';
  }
  if (event.type === 'assistant') {
    state.text = textOf(event.message?.content) || state.text;
    return '';
  }
  if (event.type === 'result') {
    if (typeof event.result === 'string' && event.result) state.text = event.result;
    if (event.is_error) state.error = String(event.result || 'Claude Code reported an error.').slice(0, 300);
    return '';
  }
  return '';
}

function parseCodexLine(line, state) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return '';
  }
  if (!event || typeof event !== 'object') return '';
  if (event.type === 'item.completed' && event.item?.type === 'agent_message' && typeof event.item.text === 'string') {
    state.text += event.item.text;
    return event.item.text;
  }
  if (event.type === 'turn.failed' || event.type === 'error') {
    const message = event.error?.message ?? event.message;
    if (typeof message === 'string' && message) state.error = message.slice(0, 300);
  }
  return '';
}

function parseVibeLine(line, state) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return '';
  }
  if (!event || event.type !== 'message' || event.role !== 'assistant' || event.source === 'turn_start') return '';
  if (event.contentBlockDelta?.text) {
    state.text += event.contentBlockDelta.text;
    return event.contentBlockDelta.text;
  }
  if (!state.text && event.generationStatus === 'completed') {
    state.text = textOf(event.content);
    return state.text;
  }
  return '';
}

const PARSERS = { claude: parseClaudeLine, codex: parseCodexLine, vibe: parseVibeLine };

export async function runAgent(agent, request, onEvent, signal) {
  if (!isAllowedAgent(agent)) return { ok: false, error: `Unknown agent: ${agent}` };
  if (signal?.aborted) return { ok: false, error: 'Stopped.' };
  const { command, args, stdin } = buildRun(agent, request);
  const cwd = await mkdtemp(join(tmpdir(), 'kriko-agent-'));
  const timeoutMs = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const state = { text: '', error: '' };
  const emit = (kind, text) => onEvent?.(kind, text);
  if (signal?.aborted) {
    void rm(cwd, { recursive: true, force: true }).catch(() => undefined);
    return { ok: false, error: 'Stopped.' };
  }
  emit('status', `Running ${AGENT_LABEL[agent]} in an empty folder with its tools off.`);

  return new Promise((done) => {
    let child;
    let settled = false;
    let bytes = 0;
    let killedBy = '';
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void rm(cwd, { recursive: true, force: true }).catch(() => undefined);
      done(payload);
    };
    try {
      child = spawn(command, args, {
        shell: false,
        cwd,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, NO_COLOR: '1', TERM: 'dumb', FORCE_COLOR: '0' },
      });
    } catch {
      finish({ ok: false, error: `The ${command} program is not installed or not on PATH.` });
      return;
    }
    const timer = setTimeout(() => {
      killedBy = 'timeout';
      child.kill();
    }, timeoutMs);
    const abort = () => {
      killedBy = 'cancelled';
      child.kill();
    };
    signal?.addEventListener('abort', abort, { once: true });
    child.stdin.on('error', () => undefined);
    child.stdin.end(stdin);

    const outDecoder = new StringDecoder('utf8');
    const errDecoder = new StringDecoder('utf8');
    const reader = lineReader((line) => {
      if (bytes > MAX_OUTPUT_BYTES) return;
      const delta = PARSERS[agent](line, state);
      if (delta) emit('text', delta);
    });
    child.stdout.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_OUTPUT_BYTES) {
        killedBy = 'output';
        child.kill();
        return;
      }
      reader.push(outDecoder.write(chunk));
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + errDecoder.write(chunk)).slice(-2_000);
    });
    child.on('error', () => {
      signal?.removeEventListener('abort', abort);
      finish({ ok: false, error: `The ${command} program could not be started.` });
    });
    child.on('close', (code) => {
      signal?.removeEventListener('abort', abort);
      reader.push(outDecoder.end());
      stderr = (stderr + errDecoder.end()).slice(-2_000);
      reader.flush();
      if (killedBy === 'timeout') finish({ ok: false, error: `${AGENT_LABEL[agent]} took longer than ${Math.round(timeoutMs / 1000)} s and was stopped.` });
      else if (killedBy === 'cancelled') finish({ ok: false, error: 'Stopped.' });
      else if (killedBy === 'output') finish({ ok: false, error: 'The agent produced too much output and was stopped.' });
      else if (state.error) finish({ ok: false, error: explain(agent, state.error) });
      else if (code !== 0) finish({ ok: false, error: explain(agent, stderr.trim().slice(-300)) || `${AGENT_LABEL[agent]} exited with code ${code}.` });
      else if (!state.text.trim()) finish({ ok: false, error: explain(agent, stderr.trim().slice(-300)) || `${AGENT_LABEL[agent]} returned an empty answer (exit ${code}).` });
      else finish({ ok: true, text: state.text.trim().slice(0, 200_000) });
    });
  });
}
