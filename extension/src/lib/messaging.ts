import type { ComparePayload } from '../compare/payload';
import type { PageProduct } from '../page/product';
import type { KPlanItem } from '../page/kbutton';

export interface WebAiAsk {
  type: 'kriko:webai';
  op: 'ask';
  prompt: string;
  system?: string;
  timeoutMs: number;
}

export interface WebAiAnswer {
  ok: boolean;
  text?: string;
  error?: string;
  reason?: 'no-origin' | 'unreachable';
}

export type RuntimeMessage =
  | { type: 'nudge:detected'; product: PageProduct | null; url: string }
  | { type: 'nudge:dismiss'; host: string }
  | { type: 'nudge:open' }
  | { type: 'k:remembered' }
  | { type: 'k:open'; product: KPlanItem }
  | { type: 'compare:open'; payload: ComparePayload; panelWidth: number; top?: number; workArea?: { left: number; top: number; width: number; height: number } }
  | { type: 'page:read'; includeShot?: boolean }
  | { type: 'page:open-panel'; question: string }
  | { type: 'agents:detect' }
  | { type: 'agents:connect-script'; platform: 'windows' | 'mac' | 'linux'; update: boolean };

export interface PageReadResult {
  product: PageProduct | null;
  url: string;
  title: string;
  shot?: string;
  error?: string;
}

export async function sendMessage<T>(message: RuntimeMessage): Promise<T> {
  return browser.runtime.sendMessage(message) as Promise<T>;
}
