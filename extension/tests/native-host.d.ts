declare module '*/native-host/protocol.mjs' {
  export const PROTOCOL: number;
  export const NATIVE_HOST_NAME: string;
  export const MAX_MESSAGE_BYTES: number;
  export const MAX_PROMPT_CHARS: number;
  export const AGENT_IDS: readonly string[];
  export const AGENT_LABEL: Record<string, string>;
  export function parseMessage(raw: unknown): { ok: true; message: Record<string, any> } | { ok: false; error: string };
  export function allowsMessage(type: string): boolean;
  export function event(id: string, kind: string, text: string): Record<string, any>;
  export function result(id: string, payload: Record<string, unknown> & { ok: boolean }): Record<string, any>;
}

declare module '*/native-host/runner.mjs' {
  export const DEFAULT_TIMEOUT_MS: number;
  export const MAX_OUTPUT_BYTES: number;
  export function isAllowedAgent(agent: string): boolean;
  export function explain(agent: string, error: string): string;
  export function binaryFor(agent: string): string;
  export function allowedCommands(agent: string): readonly string[];
  export function buildRun(agent: string, request: { prompt: string; system: string; model: string }): { command: string; args: string[]; stdin: string };
  export function runVersion(agent: string): Promise<{ agent: string; found: boolean; version: string }>;
  export function detect(): Promise<{ agents: Array<{ agent: string; found: boolean; version: string }> }>;
  export function runAgent(
    agent: string,
    request: { prompt: string; system: string; model: string; timeoutMs?: number },
    onEvent?: (kind: string, text: string) => void,
    signal?: AbortSignal,
  ): Promise<{ ok: boolean; text?: string; error?: string }>;
}

declare module '*/native-host/native.mjs' {
  export const HEADER_BYTES: number;
  export const MAX_CONCURRENT_RUNS: number;
  export function encodeMessage(value: unknown): Buffer;
  export function createFramer(onMessage: (raw: string) => void): (chunk: Buffer | Uint8Array) => void;
  export function handleMessage(
    raw: string,
    send: (value: Record<string, any>) => void,
    running: Map<string, AbortController>,
    runner?: unknown,
  ): Promise<void>;
  export function serveNativeMessaging(input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream, options?: Record<string, unknown>): void;
}

declare module '*/native-host/server.mjs' {
  export const SERVER_HOST: string;
  export const SERVER_PORT: number;
  export const MAX_BODY_BYTES: number;
  export function krikoHome(home?: string): string;
  export function tokenFile(home?: string): string;
  export function configFile(home?: string): string;
  export function loadToken(file?: string): Promise<string>;
  export function loadConfig(file?: string): Promise<{ origins: string[]; file: string }>;
  export function saveConfig(file: string, origins: string[]): Promise<void>;
  export function allowedOrigins(extensionIds: string[], port?: number): string[];
  export function originOk(headers: Record<string, unknown>, port: number): boolean;
  export function checkRequest(
    headers: Record<string, unknown>,
    expected: string,
    options?: { allowedOrigins?: string[]; port?: number },
  ): { ok: true; origin: string } | { ok: false; status: number; error: string };
  export function startServer(options?: Record<string, any>): Promise<{ port: number; token: string; origins: string[]; close(): Promise<void> }>;
}

declare module '*/native-host/installers.mjs' {
  export const STORE_EXTENSION_IDS: string[];
  export const GECKO_ID: string;
  export const HOST_FILES: string[];
  export function isExtensionId(id: unknown): boolean;
  export function manifestFor(browser: string, options: { origins: string[]; path: string }): Record<string, any>;
  export function planInstall(options: { os: string; home: string; node: string; extensionIds?: string[]; previous?: unknown }): {
    dir: string;
    origins: string[];
    files: Array<{ path: string; text: string; mode?: number }>;
    registry: Array<{ key: string; value: string }>;
  };
  export function planUninstall(options: { os: string; home: string }): { dir: string; files: string[]; registry: string[] };
}
