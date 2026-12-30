import { AccountRequestError } from '@engine/account';
import { normalizeEvent, postConsent, postEvents, splitBatches, TELEMETRY_CONSENT_VERSION, TelemetryQueue, turnTelemetryEvent, type TelemetryEvent } from '@engine/telemetry';

import type { Settings } from '../providers/types';
import type { StoredSession } from '../engine-bridge/session';

const queue = new TelemetryQueue(120);

function isTransient(error: unknown): boolean {
  if (!(error instanceof AccountRequestError)) return true;
  return error.status === 0 || error.status === 429 || error.status >= 500;
}

export async function consent(settings: Settings, session: StoredSession, usage: boolean, content: boolean): Promise<boolean> {
  if (!usage) queue.take();
  else if (!content) queue.stripContent();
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
  const batches = splitBatches(queue.take());
  for (const batch of batches) {
    try {
      await postEvents(settings.gateway, session.token, batch, appVersion);
    } catch (error) {
      if (isTransient(error)) {
        for (const event of batch) queue.record(event);
      }
    }
  }
}

export function normalize(input: { type: string; at: string; props?: Record<string, string | number | boolean>; content?: { question?: string; answer?: string } }) {
  return normalizeEvent(input);
}

export { TELEMETRY_CONSENT_VERSION };
