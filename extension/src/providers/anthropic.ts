import type { ModelRequest } from '@engine/providers';

import { addToolCall, assertNotAborted, completionOf, contentText, newToolCalls, providerError, toolCallList, type CompleteFn } from './core';

export interface AnthropicClientLike {
  messages: {
    create(body: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<unknown>;
  };
}

type Block = Record<string, unknown>;

function inputOf(argumentsText: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(argumentsText || '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function anthropicBody(request: ModelRequest, model: string): Record<string, unknown> {
  const system = request.messages
    .filter((message) => message.role === 'system')
    .map((message) => contentText(message.content))
    .filter(Boolean)
    .join('\n\n');
  const messages: Array<{ role: 'user' | 'assistant'; content: Block[] }> = [];
  const push = (role: 'user' | 'assistant', blocks: Block[]) => {
    if (!blocks.length) return;
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content.push(...blocks);
    else messages.push({ role, content: blocks });
  };
  for (const message of request.messages) {
    const text = contentText(message.content);
    if (message.role === 'system') continue;
    if (message.role === 'assistant') {
      const blocks: Block[] = [];
      if (text) blocks.push({ type: 'text', text });
      const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
      for (const raw of calls) {
        const call = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
        const fn = call?.function && typeof call.function === 'object' ? (call.function as Record<string, unknown>) : null;
        if (!call || !fn) continue;
        blocks.push({
          type: 'tool_use',
          id: typeof call.id === 'string' ? call.id : `call-${blocks.length}`,
          name: typeof fn.name === 'string' ? fn.name : '',
          input: inputOf(typeof fn.arguments === 'string' ? fn.arguments : ''),
        });
      }
      push('assistant', blocks);
      continue;
    }
    if (message.role === 'tool') {
      push('user', [{
        type: 'tool_result',
        tool_use_id: typeof message.tool_call_id === 'string' ? message.tool_call_id : '',
        content: text,
      }]);
      continue;
    }
    push('user', [{ type: 'text', text }]);
  }
  const tools = request.tools.map((tool) => {
    const fn = (tool as { function?: Record<string, unknown> }).function ?? {};
    return {
      name: typeof fn.name === 'string' ? fn.name : '',
      description: typeof fn.description === 'string' ? fn.description : '',
      input_schema: fn.parameters ?? { type: 'object', properties: {} },
    };
  });
  return {
    model,
    stream: true,
    max_tokens: request.maxTokens ?? 2048,
    temperature: 0.5,
    ...(system ? { system } : {}),
    messages,
    ...(tools.length ? { tools, tool_choice: { type: request.requireTools ? 'any' : 'auto' } } : {}),
  };
}

function finishOf(reason: string): string {
  if (reason === 'tool_use') return 'tool_calls';
  if (reason === 'max_tokens') return 'length';
  return 'stop';
}

export function anthropicComplete(client: AnthropicClientLike, model: string): CompleteFn {
  return async (request) => {
    assertNotAborted(request.signal);
    const toolState = newToolCalls();
    const inputs = new Map<number, { id: string; name: string }>();
    let text = '';
    let finish = '';
    let promptTokens = 0;
    let completionTokens = 0;
    try {
      const stream = (await client.messages.create(anthropicBody(request, model), {
        signal: request.signal,
      })) as AsyncIterable<Record<string, unknown>>;
      for await (const event of stream) {
        assertNotAborted(request.signal);
        const type = typeof event.type === 'string' ? event.type : '';
        if (type === 'message_start') {
          const message = event.message as Record<string, unknown> | undefined;
          const usage = message?.usage as Record<string, unknown> | undefined;
          promptTokens = Number(usage?.input_tokens) || promptTokens;
        }
        if (type === 'content_block_start') {
          const index = Number(event.index) || 0;
          const block = event.content_block as Record<string, unknown> | undefined;
          if (block?.type === 'tool_use') {
            toolState.saw = true;
            request.onDiscardText?.();
            inputs.set(index, {
              id: typeof block.id === 'string' ? block.id : '',
              name: typeof block.name === 'string' ? block.name : '',
            });
            addToolCall(toolState, index, { id: typeof block.id === 'string' ? block.id : '', name: typeof block.name === 'string' ? block.name : '' });
          }
        }
        if (type === 'content_block_delta') {
          const index = Number(event.index) || 0;
          const delta = event.delta as Record<string, unknown> | undefined;
          if (delta?.type === 'text_delta' && typeof delta.text === 'string') {
            text += delta.text;
            request.onText?.(delta.text);
          }
          if (delta?.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
            addToolCall(toolState, index, { arguments: delta.partial_json });
          }
        }
        if (type === 'message_delta') {
          const delta = event.delta as Record<string, unknown> | undefined;
          if (typeof delta?.stop_reason === 'string') finish = finishOf(delta.stop_reason);
          const usage = event.usage as Record<string, unknown> | undefined;
          completionTokens = Number(usage?.output_tokens) || completionTokens;
        }
      }
    } catch (error) {
      throw providerError(error, request.signal);
    }
    assertNotAborted(request.signal);
    const toolCalls = toolCallList(toolState);
    return completionOf({
      text,
      toolCalls,
      finish: finish || (toolCalls.length ? 'tool_calls' : 'stop'),
      ...(promptTokens || completionTokens
        ? { usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens } }
        : {}),
    });
  };
}
