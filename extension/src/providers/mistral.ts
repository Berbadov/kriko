import type { ModelRequest } from '@engine/providers';

import { addToolCall, assertNotAborted, completionOf, contentText, newToolCalls, providerError, toolCallList, usageOf, type CompleteFn } from './core';

export interface MistralClientLike {
  chat: {
    stream(body: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<unknown>;
  };
}

function argumentsText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return JSON.stringify(value);
  return '';
}

export function mistralBody(request: ModelRequest, model: string): Record<string, unknown> {
  const messages = request.messages.map((message) => {
    const text = contentText(message.content);
    if (message.role === 'tool') {
      return {
        role: 'tool',
        content: text,
        toolCallId: typeof message.tool_call_id === 'string' ? message.tool_call_id : undefined,
      };
    }
    if (message.role === 'assistant') {
      const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
      return {
        role: 'assistant',
        content: text || null,
        ...(calls.length
          ? {
            toolCalls: calls.map((raw) => {
              const call = raw as Record<string, unknown>;
              const fn = (call.function ?? {}) as Record<string, unknown>;
              return {
                id: typeof call.id === 'string' ? call.id : '',
                type: 'function',
                function: {
                  name: typeof fn.name === 'string' ? fn.name : '',
                  arguments: argumentsText(fn.arguments),
                },
              };
            }),
          }
          : {}),
      };
    }
    return { role: message.role, content: text };
  });
  const tools = request.tools.map((tool) => {
    const fn = (tool as { function?: Record<string, unknown> }).function ?? {};
    return {
      type: 'function',
      function: {
        name: typeof fn.name === 'string' ? fn.name : '',
        description: typeof fn.description === 'string' ? fn.description : '',
        parameters: fn.parameters ?? { type: 'object', properties: {} },
      },
    };
  });
  return {
    model,
    messages,
    temperature: 0.5,
    maxTokens: request.maxTokens ?? 2048,
    ...(tools.length ? { tools, toolChoice: request.requireTools ? 'required' : 'auto' } : {}),
  };
}

export function mistralComplete(client: MistralClientLike, model: string): CompleteFn {
  return async (request) => {
    assertNotAborted(request.signal);
    const toolState = newToolCalls();
    let text = '';
    let finish = '';
    let usage: ReturnType<typeof usageOf>;
    try {
      const stream = (await client.chat.stream(mistralBody(request, model), { signal: request.signal })) as AsyncIterable<Record<string, unknown>>;
      for await (const event of stream) {
        assertNotAborted(request.signal);
        const data = event.data && typeof event.data === 'object' ? (event.data as Record<string, unknown>) : event;
        usage = usageOf(data.usage) ?? usage;
        const choices = Array.isArray(data.choices) ? data.choices : [];
        const choice = choices[0] && typeof choices[0] === 'object' ? (choices[0] as Record<string, unknown>) : null;
        if (!choice) continue;
        if (typeof choice.finishReason === 'string') finish = choice.finishReason === 'tool_calls' ? 'tool_calls' : choice.finishReason;
        const delta = choice.delta && typeof choice.delta === 'object' ? (choice.delta as Record<string, unknown>) : null;
        if (!delta) continue;
        const piece = contentText(delta.content);
        if (piece) {
          text += piece;
          request.onText?.(piece);
        }
        const calls = Array.isArray(delta.toolCalls) ? delta.toolCalls : [];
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
            arguments: argumentsText(fn.arguments),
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
