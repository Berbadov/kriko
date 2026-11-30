import { normalizeEvent, postConsent, postEvents, TELEMETRY_CONSENT_VERSION, TelemetryQueue, turnTelemetryEvent, type TelemetryEvent } from '@engine/telemetry';

import type { Settings } from '../providers/types';
import type { StoredSession } from '../engine-bridge/session';

const queue = new TelemetryQueue(120);

export async function consent(settings: Settings, session: StoredSession, usage: boolean, content: boolean): Promise<boolean> {
  if (!usage) return false;
  try {
    await postConsent(settings.gateway, session.token, usage, content, TELEMETRY_CONSENT_VERSION);
    return true;
  } catch {
    return false;
  }
}

export function recordTurn(input: {
  question: string;
  answer: string;
  error: string;
  errorCode: string;
  stopped: boolean;
  route: string;
  escalated: boolean;
  fromScreenshot: boolean;
  searches: number;
  fetches: number;
  sources: number;
  latencyMs: number;
  firstTokenMs: number | null;
  contentAllowed: boolean;
}): void {
  const event = turnTelemetryEvent(input);
  if (!event) return;
  if (!input.contentAllowed) delete event.content;
  queue.record(event);
}

export function record(event: TelemetryEvent | null): void {
  if (event) queue.record(event);
}

export async function flush(settings: Settings, session: StoredSession | null, appVersion: string): Promise<void> {
  if (!settings.telemetry.usage || !session || !queue.size) return;
  const events = queue.take();
  try {
    await postEvents(settings.gateway, session.token, events, appVersion);
  } catch {
    for (const event of events) queue.record(event);
  }
}

export function normalize(input: { type: string; at: string; props?: Record<string, string | number | boolean>; content?: { question?: string; answer?: string } }) {
  return normalizeEvent(input);
}

export { TELEMETRY_CONSENT_VERSION };
