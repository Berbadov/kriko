import { describe, expect, it } from 'vitest';

import { AGENT_LABEL } from '../native-host/protocol.mjs';
import { buildRun, detect, isAllowedAgent, MAX_OUTPUT_BYTES, runAgent } from '../native-host/runner.mjs';

const request = { prompt: 'What is known to go wrong?', system: 'You are Kriko.', model: '' };

describe('agent runner argv', () => {
  it('only knows the three allowlisted agents', () => {
    expect(Object.keys(AGENT_LABEL).every(isAllowedAgent)).toBe(true);
    expect(isAllowedAgent('bash')).toBe(false);
    expect(() => buildRun('node', request)).toThrow();
  });

  it('never builds a shell command line: a binary plus a fixed flag list', () => {
    const nasty = '&& echo pwned';
    for (const agent of ['claude', 'codex', 'vibe']) {
      const plan = buildRun(agent, { ...request, prompt: `${nasty} list files`, model: '' });
      expect(plan.command).toMatch(/^(claude|codex|vibe)(\.exe)?$/);
      expect(plan.args).toBeInstanceOf(Array);
      expect(plan.args.every((arg: string) => !arg.includes(nasty))).toBe(true);
      expect(Object.keys(plan).sort()).toEqual(['args', 'command', 'stdin']);
    }
  });

  it('disables tools and file writing for every agent', () => {
    const claude = buildRun('claude', request).args.join(' ');
    expect(claude).toContain('--tools  --permission-mode dontAsk');
    expect(claude).toContain('--no-session-persistence');
    const codex = buildRun('codex', request).args;
    expect(codex).toContain('read-only');
    expect(codex).toContain('--ephemeral');
    const vibe = buildRun('vibe', request).args.join(' ');
    for (const tool of ['bash', 'powershell', 'write_file', 'edit', 'web_fetch', 'web_search']) {
      expect(vibe).toContain(`--disabled-tools ${tool}`);
    }
    expect(vibe).not.toContain('--auto-approve');
    expect(vibe).not.toContain('--yolo');
  });

  it('passes the prompt as one argument or on stdin, never split', () => {
    const nasty = 'say "hi" && rm -rf /; $(whoami)';
    expect(buildRun('claude', { ...request, prompt: nasty }).stdin).toBe(nasty);
    expect(buildRun('codex', { prompt: nasty, system: 's', model: '' }).args).toContain('-');
    expect(buildRun('codex', { prompt: nasty, system: 's', model: '' }).args).not.toContain(nasty);
    expect(buildRun('claude', { ...request, prompt: '-x', model: 'sonnet' }).args).toContain('sonnet');
  });

  it('reports what is installed with a version line', async () => {
    const { agents } = await detect();
    expect(agents.map((agent: { agent: string }) => agent.agent)).toEqual(['claude', 'codex', 'vibe']);
    for (const agent of agents) expect(typeof agent.version).toBe('string');
  });

  it('fails clearly and quickly for an agent that is not installed', async () => {
    expect(MAX_OUTPUT_BYTES).toBeGreaterThan(0);
    const outcome = await runAgent('bash', request);
    expect(outcome).toEqual({ ok: false, error: 'Unknown agent: bash' });
  }, 20_000);
});
