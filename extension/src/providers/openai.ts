import type { ModelRequest } from '@engine/providers';

import { addToolCall, assertNotAborted, completionOf, contentText, newToolCalls, providerError, toolCallList, usageOf, type CompleteFn } from './core';

export interface OpenAIClientLike {
  chat: {
    completions: {
      create(body: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<unknown>;
    };
  };
}

export function openAIRequestBody(request: ModelRequest, model: string): Record<string, unknown> {
  const messages = request.messages.map((message) => {
    const row = { ...message };
    const content = contentText(row.content);
    if (typeof row.content !== 'string') row.content = content;
    return row;
  });
  const body: Record<string, unknown> = {
    model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    temperature: 0.5,
    max_tokens: request.maxTokens ?? 2048,
  };
  if (request.tools.length) {
    body.tools = request.tools;
    const firstCall = !messages.some((message) => message.role === 'tool');
    // Nemotron Bolt sometimes writes its intended call as prose; requiring the
    // first research call makes it use the real tool channel.
    body.tool_choice = request.requireTools || (model.startsWith('nvidia/') && firstCall) ? 'required' : 'auto';
  }
  return body;
}

export function openAIComplete(client: OpenAIClientLike, model: string): CompleteFn {
  return async (request) => {
    assertNotAborted(request.signal);
    const toolState = newToolCalls();
    let text = '';
    let finish = '';
    let usage: ReturnType<typeof usageOf>;
    try {
      const stream = (await client.chat.completions.create(openAIRequestBody(request, model), {
        signal: request.signal,
      })) as AsyncIterable<Record<string, unknown>>;
      for await (const chunk of stream) {
        assertNotAborted(request.signal);
        usage = usageOf(chunk.usage) ?? usage;
        const choices = Array.isArray(chunk.choices) ? chunk.choices : [];
        const choice = choices[0] && typeof choices[0] === 'object' ? (choices[0] as Record<string, unknown>) : null;
        if (!choice) continue;
        if (typeof choice.finish_reason === 'string') finish = choice.finish_reason;
        const delta = choice.delta && typeof choice.delta === 'object' ? (choice.delta as Record<string, unknown>) : null;
        if (!delta) continue;
        const piece = contentText(delta.content);
        if (piece) {
          text += piece;
          request.onText?.(piece);
        }
        const calls = Array.isArray(delta.tool_calls) ? delta.tool_calls : [];
        for (const raw of calls) {
          const part = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
          const fn = part?.function && typeof part.function === 'object' ? (part.function as Record<string, unknown>) : null;
          if (!part || !fn) continue;
          if (!toolState.saw) {
            toolState.saw = true;
            request.onDiscardText?.();
          }
          addToolCall(toolState, Number(part.index) || 0, {
            id: typeof part.id === 'string' ? part.id : '',
            name: typeof fn.name === 'string' ? fn.name : '',
            arguments: typeof fn.arguments === 'string'
              ? fn.arguments
              : fn.arguments === undefined || fn.arguments === null
                ? ''
                : JSON.stringify(fn.arguments),
          });
        }
      }
    } catch (error) {
      throw providerError(error, request.signal);
    }
    assertNotAborted(request.signal);
    return completionOf({ text, toolCalls: toolCallList(toolState), finish, usage });
  };
}
