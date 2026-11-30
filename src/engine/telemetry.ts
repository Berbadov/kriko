/**
 * Opt-in product telemetry for the hosted service, as the Kriko server's
 * contract describes it (server/README.md, "Telemetry (opt-in)").
 *
 * Pure: no React, no storage, no native modules. The telemetry context owns
 * consent and the queue, and posts with the bearer the store holds; the
 * offline tests call the functions with plain objects. The server re-checks
 * everything, so nothing here is a security boundary — it only keeps batches
 * valid so whole requests are not rejected.
 */

import { AccountRequestError, parseConsent, parseServerError, type TelemetryConsent } from './account';

export { NO_CONSENT, parseConsent, type TelemetryConsent } from './account';

/** The privacy-policy version a consent choice was made under. */
export const TELEMETRY_CONSENT_VERSION = '2026-11';

export const TELEMETRY_EVENT_TYPES = [
  'turn_done',
  'turn_failed',
  'answer_feedback',
  'quota_hit',
  'ad_shown',
  'ad_reward',
  'paywall_view',
  'purchase',
  'app_open',
  'screenshot_read',
  'watch_check',
  'setting_changed',
] as const;
export type TelemetryType = (typeof TELEMETRY_EVENT_TYPES)[number];

export type TelemetryProps = Record<string, string | number | boolean>;

export interface TelemetryContent {
  question?: string;
  answer?: string;
}

export interface TelemetryEvent {
  type: TelemetryType;
  /** ISO time. The server keeps only the last 7 days. */
  at: string;
  props?: TelemetryProps;
  content?: TelemetryContent;
}

const MAX_PROPS = 30;
const MAX_PROP_STRING = 200;
const MAX_QUESTION = 2_000;
const MAX_ANSWER = 6_000;
const MAX_BATCH_EVENTS = 50;
const MAX_BATCH_BYTES = 64 * 1024;
const PROP_KEY = /^[a-z][a-z0-9_]{0,39}$/;
const VERSION_PATTERN = /^[\w.+-]{1,32}$/;
/** How far back the server accepts an event, and how far ahead it forgives a clock skew. */
const OLDEST_MS = 7 * 24 * 60 * 60 * 1000;
const SKEW_MS = 5 * 60 * 1000;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * A `POST /v1/consent` body, or null when the choice is not one the server
 * accepts (content without usage, a bad version). The version is the privacy
 * policy the reader agreed to.
 */
export function consentBody(
  usage: boolean,
  content: boolean,
  version: string,
): { usage: boolean; content: boolean; version: string } | null {
  const trimmed = text(version);
  if (content && !usage) return null;
  if (!VERSION_PATTERN.test(trimmed)) return null;
  return { usage, content, version: trimmed };
}

/**
 * One event shaped the way the server stores it, or null when the server
 * would drop it anyway (an unknown type, a time outside its window). Text is
 * truncated to the server's limits so a whole batch is not rejected over one
 * long string.
 */
export function normalizeEvent(candidate: {
  type: string;
  at: string | Date;
  props?: TelemetryProps;
  content?: TelemetryContent;
}): TelemetryEvent | null {
  const type = candidate.type as TelemetryType;
  if (!(TELEMETRY_EVENT_TYPES as readonly string[]).includes(candidate.type)) return null;
  const time = candidate.at instanceof Date ? candidate.at.getTime() : Date.parse(candidate.at);
  const now = Date.now();
  if (!Number.isFinite(time) || time > now + SKEW_MS || time < now - OLDEST_MS) return null;

  const props: TelemetryProps = {};
  let propCount = 0;
  for (const [key, value] of Object.entries(candidate.props ?? {})) {
    if (propCount >= MAX_PROPS) break;
    if (!PROP_KEY.test(key)) continue;
    if (typeof value === 'string') {
      props[key] = value.slice(0, MAX_PROP_STRING);
      propCount += 1;
    } else if (typeof value === 'number') {
      props[key] = Number.isFinite(value) ? Math.round(value) : 0;
      propCount += 1;
    } else if (typeof value === 'boolean') {
      props[key] = value;
      propCount += 1;
    }
  }

  const content = candidate.content
    ? {
      ...(candidate.content.question ? { question: candidate.content.question.slice(0, MAX_QUESTION) } : {}),
      ...(candidate.content.answer ? { answer: candidate.content.answer.slice(0, MAX_ANSWER) } : {}),
    }
    : undefined;
  if (content && !content.question && !content.answer) return null;

  return {
    type,
    at: new Date(time).toISOString(),
    ...(Object.keys(props).length ? { props } : {}),
    ...(content ? { content } : {}),
  };
}

/** Events packed into requests the server accepts: at most 50 and 64 KB each. */
export function splitBatches(events: readonly TelemetryEvent[]): TelemetryEvent[][] {
  const batches: TelemetryEvent[][] = [];
  let batch: TelemetryEvent[] = [];
  let bytes = 2; // []
  for (const event of events) {
    const size = JSON.stringify(event).length + 1; // comma or closing bracket
    if (batch.length >= MAX_BATCH_EVENTS || (batch.length > 0 && bytes + size > MAX_BATCH_BYTES)) {
      batches.push(batch);
      batch = [];
      bytes = 2;
    }
    batch.push(event);
    bytes += size;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

async function post(
  api: string,
  path: string,
  token: string,
  body: unknown,
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(`${api}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AccountRequestError(0, 'The Kriko service could not be reached.');
  }
  const parsed = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const { message, code } = parseServerError(parsed);
    throw new AccountRequestError(response.status, message || `The Kriko service answered ${response.status}.`, code);
  }
  return record(parsed);
}

/** Record a consent choice. Withdrawing makes the server delete at once. */
export async function postConsent(
  api: string,
  token: string,
  usage: boolean,
  content: boolean,
  version: string,
): Promise<TelemetryConsent> {
  const body = consentBody(usage, content, version);
  if (!body) throw new AccountRequestError(0, 'Sharing questions and answers needs usage sharing on too.');
  const answered = await post(api, '/v1/consent', token, body);
  return parseConsent(answered.consent ?? answered);
}

/** One batch of events. The server drops what it does not want and says how much it kept. */
export async function postEvents(
  api: string,
  token: string,
  events: readonly TelemetryEvent[],
  appVersion: string,
): Promise<{ accepted: number; dropped: number }> {
  if (!events.length) return { accepted: 0, dropped: 0 };
  const version = VERSION_PATTERN.test(text(appVersion)) ? text(appVersion) : '';
  const answered = await post(api, '/v1/telemetry', token, {
    events,
    ...(version ? { appVersion: version } : {}),
  });
  return {
    accepted: Number(answered.accepted) || 0,
    dropped: Number(answered.dropped) || 0,
  };
}

/**
 * A small in-memory buffer, so events ride in batches instead of one request
 * each. Not persisted: an event the server would keep is at most a few
 * seconds old when the app dies, and the next turn's batch carries the rest.
 */
export class TelemetryQueue {
  private events: TelemetryEvent[] = [];
  /** Events kept per queue; the oldest are dropped first. */
  readonly cap: number;

  constructor(cap = 200) {
    this.cap = cap;
  }

  get size(): number {
    return this.events.length;
  }

  /** True when a flush should not wait for the timer. */
  get full(): boolean {
    return this.events.length >= 20;
  }

  record(event: TelemetryEvent): void {
    this.events.push(event);
    if (this.events.length > this.cap) this.events.splice(0, this.events.length - this.cap);
  }

  /** Hand over everything buffered; the queue is empty afterwards. */
  take(): TelemetryEvent[] {
    return this.events.splice(0, this.events.length);
  }

  /** Withdraw content sharing from what has not been sent yet. */
  stripContent(): void {
    this.events = this.events.map((event) => (event.content ? { ...event, content: undefined } : event));
  }
}

/* --------------------------------------------------------------- bus -- */

/**
 * The turn pipeline lives in the store, which cannot reach a context. It
 * hands finished turns to whatever the telemetry context registered, so
 * emission needs no imports beyond this pure module.
 */
type TelemetrySink = (event: TelemetryEvent) => void;

let sink: TelemetrySink | null = null;

export function setTelemetrySink(next: TelemetrySink | null): void {
  sink = next;
}

export function emitTelemetry(event: TelemetryEvent): void {
  sink?.(event);
}

/**
 * A turn refused for an allowance limit. `plan` and `bonus_checks` come from
 * the account when the context queues the event.
 */
export function quotaHitEvent(code: string): TelemetryEvent | null {
  return normalizeEvent({ type: 'quota_hit', at: new Date(), props: { code: code.slice(0, 200) } });
}

/**
 * The app came to the foreground; `cold` marks the first open of the process.
 * `plan` and `signed_in` come from the account at queue time.
 */
export function appOpenEvent(cold: boolean, locale: string): TelemetryEvent | null {
  return normalizeEvent({
    type: 'app_open',
    at: new Date(),
    props: { cold, ...(locale ? { locale } : {}) },
  });
}

/** One screenshot read (vision turn). `followed_by_research` is set when a turn consumes the read's parent turn. */
export function screenshotReadEvent(input: {
  ok: boolean;
  latencyMs: number;
  images: number;
  followedByResearch: boolean;
}): TelemetryEvent | null {
  return normalizeEvent({
    type: 'screenshot_read',
    at: new Date(),
    props: {
      ok: input.ok,
      images: Math.max(1, Math.round(input.images)),
      followed_by_research: input.followedByResearch,
      latency_ms: Math.max(0, Math.round(input.latencyMs)),
    },
  });
}

/** One price-watch check. */
export function watchCheckEvent(input: {
  outcome: 'unchanged' | 'price_drop' | 'failed';
  searches: number;
  fetches: number;
  latencyMs: number;
}): TelemetryEvent | null {
  return normalizeEvent({
    type: 'watch_check',
    at: new Date(),
    props: {
      outcome: input.outcome,
      searches: Math.max(0, Math.round(input.searches)),
      fetches: Math.max(0, Math.round(input.fetches)),
      latency_ms: Math.max(0, Math.round(input.latencyMs)),
    },
  });
}

/** An ad was displayed (`answer` for the card under a finished answer). `plan` comes from the account. */
export function adShownEvent(placement: string): TelemetryEvent | null {
  return normalizeEvent({ type: 'ad_shown', at: new Date(), props: { placement: placement.slice(0, 200) } });
}

/** A rewarded ad was watched; `credited` says the server added the check. `plan` comes from the account. */
export function adRewardEvent(input: {
  placement: string;
  credited: boolean;
  rewardProgress: number;
}): TelemetryEvent | null {
  return normalizeEvent({
    type: 'ad_reward',
    at: new Date(),
    props: {
      placement: input.placement.slice(0, 200),
      credited: input.credited,
      reward_progress: Math.max(0, Math.round(input.rewardProgress)),
    },
  });
}

/** The plans screen was shown. `plan` comes from the account. */
export function paywallViewEvent(source: string): TelemetryEvent | null {
  return normalizeEvent({ type: 'paywall_view', at: new Date(), props: { source: source.slice(0, 200) } });
}

/** A store purchase attempt ended. */
export function purchaseEvent(input: {
  product: string;
  plan: string;
  outcome: 'success' | 'cancelled' | 'failed';
}): TelemetryEvent | null {
  return normalizeEvent({
    type: 'purchase',
    at: new Date(),
    props: {
      product: input.product.slice(0, 200),
      plan: input.plan.slice(0, 200),
      outcome: input.outcome,
    },
  });
}

/** One setting changed; the value is an enum, a number or a bool, never free text. */
export function settingChangedEvent(setting: string, value: string | number | boolean): TelemetryEvent | null {
  return normalizeEvent({ type: 'setting_changed', at: new Date(), props: { setting: setting.slice(0, 200), value } });
}

/**
 * One finished turn as a `turn_done` or `turn_failed` event, or null for a
 * turn the reader stopped (that is not a failure of the product).
 */
export function turnTelemetryEvent(input: {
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
}): TelemetryEvent | null {
  if (input.stopped) return null;
  const failed = Boolean(input.error) && !input.answer;
  return normalizeEvent({
    type: failed ? 'turn_failed' : 'turn_done',
    at: new Date(),
    props: {
      route: input.route === 'quick' ? 'quick' : 'research',
      ...(input.escalated ? { escalated: true } : {}),
      ...(input.fromScreenshot ? { from_screenshot: true } : {}),
      latency_ms: Math.max(0, Math.round(input.latencyMs)),
      ...(input.firstTokenMs !== null ? { first_token_ms: Math.max(0, Math.round(input.firstTokenMs)) } : {}),
      ...(failed
        ? { error_code: input.errorCode || 'upstream_error' }
        : {
          searches: input.searches,
          fetches: input.fetches,
          sources: input.sources,
          answer_chars: input.answer.length,
        }),
    },
    // A failure carries the question only; the answer never existed and the
    // error is already the `error_code` prop.
    content: failed
      ? (input.question ? { question: input.question } : undefined)
      : { question: input.question, answer: input.answer },
  });
}
