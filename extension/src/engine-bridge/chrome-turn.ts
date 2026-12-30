import type { Message, Source, StepKind, TurnResult } from '@engine/types';

import { cleanOutboundUrl } from '@engine/outboundUrl';
import type { MagnetAccount } from '../account/magnet';
import { completeFor } from '../providers';
import type { Settings } from '../providers/types';
import type { SourceRule } from '../sources/model';
import type { StoredSession } from './session';
import { turnDependencies } from './deps';

const MAX_EVIDENCE = 5;

const SYSTEM = [
  'You are Kriko, a check-before-you-buy assistant.',
  'Answer only from the evidence in this message. Never add a product fact, price, recall or fault from memory.',
  'Put the source number in square brackets beside every finding, for example [2].',
  'Say clearly when the evidence does not settle something. Do not turn a single owner report into a pattern.',
  'Keep the answer short and concrete, in the language of the question.',
].join(' ');

function evidenceOf(hits: ReadonlyArray<{ url: string; title: string; snippet: string; pageText: string }>): string {
  return hits.map((hit, index) => {
    const body = (hit.pageText || hit.snippet).replace(/\s+/g, ' ').trim().slice(0, 1600);
    return `[${index + 1}] ${hit.title || hit.url}\n${hit.url}\n${body}`;
  }).join('\n\n');
}

export async function runChromeTurn(input: {
  question: string;
  history: Message[];
  settings: Settings;
  session: StoredSession | null;
  language: 'en' | 'tr';
  signal?: AbortSignal;
  onText?: (delta: string) => void;
  onSources?: (sources: Source[]) => void;
  onStep?: (kind: StepKind, text: string) => void;
  sourceRules?: readonly SourceRule[];
  account?: MagnetAccount | null;
}): Promise<TurnResult> {
  const result: TurnResult = {
    text: '',
    steps: [],
    sources: [],
    actions: [],
    searches: 0,
    reads: 0,
    unverified: false,
    stopped: false,
    error: '',
    route: 'research',
  };
  const step = (kind: 'search' | 'note' | 'error', text: string) => {
    result.steps.push({ id: `${Date.now().toString(36)}-${result.steps.length}`, kind, text, at: Date.now() });
    input.onStep?.(kind, text);
  };
  const deps = turnDependencies(input.settings, input.session, 'research', input.sourceRules ?? [], input.account ?? null);
  const queries = [input.question.trim()];
  if (queries[0] && queries[0].split(/\s+/).length < 12) queries.push(`${queries[0]} problems complaints`);
  const seen = new Set<string>();
  const hits: Array<{ url: string; title: string; snippet: string; pageText: string }> = [];
  for (const query of queries) {
    if (input.signal?.aborted || hits.length >= MAX_EVIDENCE) break;
    step('search', query);
    result.searches += 1;
    const outcome = await deps.search!(query, 5, { url: '', key: '' }, input.signal);
    if (outcome.error) {
      step('error', outcome.error);
      continue;
    }
    for (const hit of outcome.hits) {
      if (seen.has(hit.url) || hits.length >= MAX_EVIDENCE) continue;
      seen.add(hit.url);
      hits.push(hit);
    }
  }
  result.sources = hits.map((hit, index): Source => {
    const url = cleanOutboundUrl(hit.url) || hit.url;
    let host = url;
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      // The address is not parseable; the source still carries it.
    }
    return { n: index + 1, url, title: hit.title || host, host };
  });
  input.onSources?.(result.sources);
  if (!hits.length) {
    result.error = input.language === 'tr'
      ? 'Bu soru için kaynak bulunamadı. Kriko araması veya bir arama anahtarı gerekiyor.'
      : 'No sources were found for this question. Kriko search or a search key is needed.';
    step('error', result.error);
    return result;
  }
  const conversation = input.history.slice(-6)
    .filter((message) => message.text.trim())
    .map((message) => `${message.role === 'assistant' ? 'Kriko' : 'Reader'}: ${message.text.slice(0, 1200)}`)
    .join('\n\n');
  const prompt = [
    conversation ? `Earlier conversation:\n${conversation}` : '',
    `Evidence:\n${evidenceOf(hits)}`,
    `Question: ${input.question}`,
  ].filter(Boolean).join('\n\n');
  const label = input.settings.route === 'agent'
    ? 'The installed agent'
    : input.settings.route === 'webai'
      ? 'The web chat tab'
      : 'The on-device model';
  try {
    const complete = completeFor(input.settings);
    const completion = await complete({
      apiKey: input.settings.route === 'chrome' ? 'chrome-ai' : 'kriko-turn',
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: prompt },
      ],
      tools: [],
      requireTools: false,
      timeoutMs: 120_000,
      signal: input.signal,
      onText: (delta) => {
        result.text += delta;
        input.onText?.(delta);
      },
    });
    result.text = (result.text || completion.text).trim();
    if (!result.text) result.error = `${label} returned an empty answer.`;
  } catch (error) {
    if (input.signal?.aborted) {
      result.stopped = true;
      return result;
    }
    result.error = error instanceof Error ? error.message : `${label} could not answer.`;
    step('error', result.error);
  }
  return result;
}
