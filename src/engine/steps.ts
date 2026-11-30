/**
 * The steps a running answer shows, as the live log the reader follows: each
 * search, page read, thought and comparison, in the order it happened.
 *
 * The run engine reports a step when it starts and again when it ends, so a
 * row can breathe while it is the current one and settle when it is done. The
 * store keeps the list beside the message; nothing here reads the clock except
 * to stamp a step, so a reopened chat shows the same log it showed live.
 */

import type { StepEvent, StepEventKind } from './types';

/** The most rows one answer keeps; a long research run adds them without end. */
export const MAX_EVENTS = 40;

/** A step's ending, matched to the step it closes. */
export interface StepEnd {
  id: string;
  detail?: string;
}

/**
 * The model's one-line note before a tool call, when it wrote one. Short
 * prose is a thought worth showing; a long paragraph is the model talking
 * itself into the call and reads as noise in a one-line row.
 */
export function noteOf(text: string): string {
  const line = text
    .replace(/<\|[^|]+\|>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[-*•]\s*/, '')
    .replace(/[.!?…]+$/, '');
  if (!line || line.length > 160) return '';
  return line;
}

/** "3 kez arandı · 5 sayfa okundu": the folded header's summary, part by part. */
export function stepSummaryParts(events: StepEvent[]): string[] {
  const count = (kind: StepEventKind) => events.filter((event) => event.kind === kind).length;
  const searches = count('search');
  const reads = count('read');
  const compares = count('compare');
  return [
    searches ? `Searched ${searches} time${searches === 1 ? '' : 's'}` : '',
    reads ? `Read ${reads} page${reads === 1 ? '' : 's'}` : '',
    compares ? `Compared ${compares} product${compares === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
}

/** The whole folded summary in one English run. */
export function stepSummary(events: StepEvent[]): string {
  return stepSummaryParts(events).join(' · ');
}

/**
 * Whether a log line is the app's own bookkeeping (a token count, the research
 * budget) rather than work the reader can follow.
 */
export function isInternalNote(text: string): boolean {
  const line = text.trim();
  return line.startsWith('diagnostic:')
    || line.startsWith('Research budget:')
    || line === 'Reviewing sources…'
    || line === 'Writing the answer…'
    || line === 'Reviewing what the sources say'
    || line === 'Writing the answer';
}

/** The same test for a step event's detail. */
export function isInternalStep(event: StepEvent): boolean {
  return isInternalNote(event.detail);
}

/** A step's text without the "Thinking:" prefix the old log drew beside it. */
export function stepText(text: string): string {
  return text.replace(/^Thinking:\s*/i, '').trim();
}

function detailOf(event: StepEvent): string {
  return stepText(event.detail);
}

/** A step as the folded log's one line, in the past tense. */
export function stepLine(event: StepEvent): string {
  const detail = detailOf(event);
  if (event.kind === 'search') return `Searched “${detail}”`;
  if (event.kind === 'read') return `Read ${detail}`;
  if (event.kind === 'compare') return `Compared ${detail}`;
  if (event.kind === 'open') return `Opened ${detail}`;
  if (event.kind === 'error') return `Failed: ${detail}`;
  return detail;
}

/** The same step as the running line, in the present tense. */
export function stepPhrase(event: StepEvent): string {
  const detail = detailOf(event);
  if (event.kind === 'search') return `Searching “${detail}”…`;
  if (event.kind === 'read') return `Reading ${detail}…`;
  if (event.kind === 'compare') return `Comparing ${detail}…`;
  if (event.kind === 'open') return `Opening ${detail}…`;
  if (event.kind === 'error') return `Failed: ${detail}`;
  if (detail === 'Writing the answer…' || detail === 'Writing the answer') return 'Writing the answer…';
  if (/^Reviewing/.test(detail)) return 'Reviewing the sources…';
  return detail;
}

/**
 * The rows as the reader sees them: the same action twice in a row is one row
 * with a count, so two searches in one round are one line rather than a stack
 * of near-identical ones. A finished row keeps its own detail unless the merge
 * gave it a new one.
 */
export function mergeSteps(events: StepEvent[]): StepEvent[] {
  const rows: StepEvent[] = [];
  for (const event of events) {
    const last = rows[rows.length - 1];
    if (last && last.kind === event.kind && event.kind !== 'error') {
      rows[rows.length - 1] = {
        ...last,
        detail: event.detail,
        endedAt: event.endedAt,
        count: (last.count ?? 1) + 1,
      };
      continue;
    }
    rows.push(event);
  }
  return rows;
}

/** Whether the newest row is still being worked on. */
export function isRunning(events: StepEvent[]): boolean {
  const last = events[events.length - 1];
  return Boolean(last) && last.endedAt === undefined;
}
