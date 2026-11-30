export const AGENT_IDS = ['claude', 'codex', 'vibe'] as const;

export type AgentId = (typeof AGENT_IDS)[number];

export const AGENT_LABEL: Record<AgentId, string> = {
  claude: 'Claude Code',
  codex: 'Codex CLI',
  vibe: 'Mistral Vibe',
};

export const NATIVE_HOST_NAME = 'cc.kriko.agents';
export const AGENT_SERVER_URL = 'http://127.0.0.1:8787';

export const WEB_SITES = ['gemini', 'claude', 'chatgpt'] as const;

export type WebSite = (typeof WEB_SITES)[number];

export const WEB_SITE_ORIGIN: Record<WebSite, string> = {
  gemini: 'https://gemini.google.com',
  claude: 'https://claude.ai',
  chatgpt: 'https://chatgpt.com',
};

export interface AgentSettings {
  id: AgentId;
  model: string;
  webSite: WebSite;
}

export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  id: 'claude',
  model: '',
  webSite: 'gemini',
};
