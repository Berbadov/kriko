/**
 * The Kriko server's research input limit, seen from the phone.
 *
 * The gateway refuses a research chat body whose messages it estimates over
 * 12,000 tokens (413 `request_too_large`). Its estimate is characters / 3.5
 * over every message's text, tool results and tool-call arguments, with CJK
 * and wider scripts (code points from U+2E80, emoji included) at one token
 * each, and each image at a flat 1,500. This module mirrors that formula
 * (`server/src/gateway.ts`, `estimateMessages`) and shrinks a research request
 * before it is sent, so a turn never dies on a 413.
 *
 * Pure: no React, no network.
 */

/** The gateway's research input limit (estimated tokens). */
export const RESEARCH_INPUT_LIMIT = 12_000;
/** What the phone aims for, leaving room for the estimate's rounding. */
export const RESEARCH_INPUT_TARGET = 11_000;
/** Estimated tokens one image counts for on the research and quick routes. */
export const IMAGE_TOKENS = 1_500;

/** chars / 3.5, but CJK and wider scripts (and emoji) at one token each. */
export function estimateTextTokens(text: string): number {
  let narrow = 0;
  let wide = 0;
  for (const char of text) {
    if ((char.codePointAt(0) ?? 0) >= 0x2e80) wide += 1;
    else narrow += 1;
  }
  return narrow / 3.5 + wide;
}

function messageTokens(raw: unknown): number {
  const message = (raw ?? {}) as Record<string, unknown>;
  let tokens = 0;
  const parts = Array.isArray(message.content) ? message.content : [message.content];
  for (const part of parts) {
    if (typeof part === 'string') tokens += estimateTextTokens(part);
    else if (part && typeof part === 'object') {
      const typed = part as Record<string, unknown>;
      if (typed.type === 'image_url' || typed.image_url !== undefined) tokens += IMAGE_TOKENS;
      else if (typeof typed.text === 'string') tokens += estimateTextTokens(typed.text);
      else tokens += estimateTextTokens(JSON.stringify(typed));
    }
  }
  if (Array.isArray(message.tool_calls)) tokens += estimateTextTokens(JSON.stringify(message.tool_calls));
  return tokens;
}

/** The gateway's estimate of a research or quick chat body's `messages` (images counted flat). */
export function estimateRequestTokens(messages: readonly unknown[]): number {
  let tokens = 0;
  for (const message of messages) tokens += messageTokens(message);
  return Math.ceil(tokens);
}

export interface FitOutcome {
  /** The estimate after fitting. */
  tokens: number;
  /** The estimate before anything was trimmed. */
  before: number;
  /** Page texts reduced to their snippets. */
  pagesTrimmed: number;
  /** History messages dropped. */
  historyDropped: number;
  /** True when a last-resort cut (snippets, titles or message text) was needed. */
  clipped: boolean;
}

type Row = Record<string, unknown>;

function parseTool(message: Row): Row | null {
  if (message.role !== 'tool' || typeof message.content !== 'string') return null;
  try {
    const parsed = JSON.parse(message.content) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Row) : null;
  } catch {
    return null;
  }
}

function snippetOf(text: string, limit = 300): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, limit);
}

/**
 * Shrink `messages` in place until the estimate is at or under `target`:
 *
 * 1. the oldest tool results' page texts drop to their snippets, one hit at a time;
 * 2. then the `droppable` messages (prior conversation) go, oldest first;
 * 3. then tool results' snippets and titles shorten;
 * 4. last resort: the longest remaining non-system message is cut.
 *
 * Changes are kept: a page text trimmed for this call stays trimmed for the
 * rest of the turn, so later calls never grow back over the limit.
 */
export function fitResearchRequest(
  messages: Row[],
  target = RESEARCH_INPUT_TARGET,
  droppable: ReadonlySet<Row> = new Set(),
): FitOutcome {
  const before = estimateRequestTokens(messages);
  const outcome: FitOutcome = { tokens: before, before, pagesTrimmed: 0, historyDropped: 0, clipped: false };
  if (before <= target) return outcome;
  let tokens = messages.reduce((sum, message) => sum + messageTokens(message), 0);
  const over = () => Math.ceil(tokens) > target;
  const rewrite = (message: Row, value: Row) => {
    const old = messageTokens(message);
    message.content = JSON.stringify(value);
    tokens += messageTokens(message) - old;
  };

  // 1. Page texts, oldest tool result first.
  for (const message of messages) {
    if (!over()) break;
    const value = parseTool(message);
    if (!value) continue;
    if (Array.isArray(value.results)) {
      for (const row of value.results as Row[]) {
        if (!over()) break;
        if (!row || typeof row !== 'object' || typeof row.page_text !== 'string' || !row.page_text) continue;
        if (typeof row.snippet !== 'string' || !row.snippet) row.snippet = snippetOf(row.page_text);
        delete row.page_text;
        outcome.pagesTrimmed += 1;
        rewrite(message, value);
      }
    } else if (typeof value.page_text === 'string' && value.page_text) {
      value.snippet = snippetOf(value.page_text);
      delete value.page_text;
      outcome.pagesTrimmed += 1;
      rewrite(message, value);
    }
  }

  // 2. Prior conversation, oldest first.
  for (let index = 0; index < messages.length && over(); ) {
    if (droppable.has(messages[index])) {
      tokens -= messageTokens(messages[index]);
      messages.splice(index, 1);
      outcome.historyDropped += 1;
    } else {
      index += 1;
    }
  }

  // 3. Snippets and titles (wide scripts can make even these large).
  for (const message of messages) {
    if (!over()) break;
    const value = parseTool(message);
    if (!value) continue;
    const rows = Array.isArray(value.results) ? (value.results as Row[]) : [value];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      if (typeof row.snippet === 'string') row.snippet = snippetOf(row.snippet, 160);
      if (typeof row.title === 'string') row.title = row.title.slice(0, 100);
    }
    outcome.clipped = true;
    rewrite(message, value);
  }

  // 4. Cut the longest non-system text until it fits.
  while (over()) {
    let longest: Row | null = null;
    let longestTokens = 0;
    for (const message of messages) {
      if (message.role === 'system' || typeof message.content !== 'string' || message.content.length <= 1) continue;
      const size = estimateTextTokens(message.content);
      if (size > longestTokens) {
        longest = message;
        longestTokens = size;
      }
    }
    if (!longest || longestTokens < 50) break;
    const content = longest.content as string;
    const excess = Math.ceil(tokens) - target;
    // A char is worth at least 1/3.5 token, so cutting 3.5 chars per excess
    // token (and a little more) brings this message's share under the target.
    const keep = Math.max(0, content.length - Math.ceil(excess * 3.5) - 16);
    const old = messageTokens(longest);
    longest.content = `${content.slice(0, keep)}…`;
    const delta = messageTokens(longest) - old;
    if (delta >= 0) break;
    tokens += delta;
    outcome.clipped = true;
  }

  outcome.tokens = estimateRequestTokens(messages);
  return outcome;
}
