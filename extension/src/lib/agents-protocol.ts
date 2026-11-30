export const AGENTS_CHANNEL = 'kriko-agent-host';

export interface AgentInfo {
  agent: string;
  found: boolean;
  version: string;
}

export type DetectReply = { state: 'ok'; agents: AgentInfo[] } | { state: 'not-installed'; error: string };

export type RunReply = { ok: true; text: string } | { ok: false; error: string };

export interface AgentsPortEvent {
  id: string;
  kind: 'text' | 'status' | 'result';
  text?: string;
  ok?: boolean;
  reason?: 'not-installed';
}

export type AgentsPortRequest = {
  type: 'agents:run';
  id: string;
  agent: string;
  prompt: string;
  system?: string;
  model?: string;
  timeoutMs?: number;
};

export type AgentsPortCommand = { type: 'agents:cancel'; id: string };
