import { ProviderError, type Completion } from '@engine/providers';

import { assertNotAborted, completionOf, providerError, type CompleteFn } from './core';

export type ChromeAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable';

export interface LanguageModelSession {
  promptStreaming(prompt: string, options?: { signal?: AbortSignal }): ReadableStream<string>;
  destroy?: () => void;
}

export interface LanguageModelApi {
  availability(options?: Record<string, unknown>): Promise<ChromeAvailability>;
  create(options?: Record<string, unknown>): Promise<LanguageModelSession>;
}

export function chromeAIAvailable(): Promise<ChromeAvailability> {
  const api = (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel;
  if (!api) return Promise.resolve('unavailable');
  return api.availability({ expectedInputs: [{ type: 'text' }], expectedOutputs: [{ type: 'text' }] }).catch(() => 'unavailable');
}

const SYSTEM = [
  'You are Kriko. Answer only from the evidence supplied in the conversation.',
  'Name the source number beside every finding, like [1].',
  'Say plainly when the evidence does not settle something; never invent a product fact, price or recall.',
  'Be concise, in the language of the question.',
].join(' ');

function promptOf(messages: readonly Record<string, unknown>[]): { system: string; conversation: string } {
  let system = SYSTEM;
  const lines: string[] = [];
  for (const message of messages) {
    const content = typeof message.content === 'string' ? message.content : '';
    if (!content) continue;
    if (message.role === 'system') {
      system += `\n\n${content}`;
      continue;
    }
    lines.push(`${message.role === 'assistant' ? 'Kriko' : 'Reader'}: ${content}`);
  }
  return { system, conversation: lines.join('\n\n') };
}

export function chromeComplete(api: LanguageModelApi): CompleteFn {
  return async (request): Promise<Completion> => {
    assertNotAborted(request.signal);
    if (request.tools.length && request.requireTools) {
      throw new ProviderError(400, 'The on-device model cannot call Kriko’s search tools. Choose Kriko or add a provider key.', '', 'incomplete');
    }
    const { system, conversation } = promptOf(request.messages);
    let session: LanguageModelSession | null = null;
    let text = '';
    try {
      session = await api.create({
        initialPrompts: [{ role: 'system', content: system }],
        ...(request.signal ? { signal: request.signal } : {}),
      });
      const stream = session.promptStreaming(conversation, request.signal ? { signal: request.signal } : undefined);
      for await (const chunk of stream as unknown as AsyncIterable<string>) {
        assertNotAborted(request.signal);
        text += chunk;
        request.onText?.(chunk);
      }
    } catch (error) {
      throw providerError(error, request.signal);
    } finally {
      try {
        session?.destroy?.();
      } catch {
        // The session is already gone.
      }
    }
    assertNotAborted(request.signal);
    return completionOf({ text, finish: 'stop' });
  };
}
