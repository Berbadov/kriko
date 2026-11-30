import type { ModelRequest } from '@engine/providers';

import { assertNotAborted, completionOf, contentText, providerError, type CompleteFn } from './core';

export interface GoogleClientLike {
  models: {
    generateContentStream(body: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<unknown>;
  };
}

type Part = Record<string, unknown>;

function parseArgs(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object') return value as Record<string, unknown>;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function googleBody(request: ModelRequest, model: string): Record<string, unknown> {
  const system = request.messages
    .filter((message) => message.role === 'system')
    .map((message) => contentText(message.content))
    .filter(Boolean)
    .join('\n\n');
  const callNames = new Map<string, string>();
  const contents: Array<{ role: 'user' | 'model'; parts: Part[] }> = [];
  for (const message of request.messages) {
    if (message.role === 'system') continue;
    const text = contentText(message.content);
    if (message.role === 'tool') {
      const id = typeof message.tool_call_id === 'string' ? message.tool_call_id : '';
      contents.push({
        role: 'user',
        parts: [{
          functionResponse: {
            ...(id ? { id } : {}),
            name: callNames.get(id) || 'tool',
            response: { result: parseArgs(text) },
          },
        }],
      });
      continue;
    }
    if (message.role === 'assistant') {
      const parts: Part[] = [];
      if (text) parts.push({ text });
      const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
      for (const raw of calls) {
        const call = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
        const fn = call?.function && typeof call.function === 'object' ? (call.function as Record<string, unknown>) : null;
        if (!call || !fn) continue;
        const name = typeof fn.name === 'string' ? fn.name : '';
        const id = typeof call.id === 'string' ? call.id : '';
        if (id) callNames.set(id, name);
        parts.push({ functionCall: { name, args: parseArgs(fn.arguments) } });
      }
      contents.push({ role: 'model', parts });
      continue;
    }
    contents.push({ role: 'user', parts: [{ text }] });
  }
  const declarations = request.tools.map((tool) => {
    const fn = (tool as { function?: Record<string, unknown> }).function ?? {};
    return {
      name: typeof fn.name === 'string' ? fn.name : '',
      description: typeof fn.description === 'string' ? fn.description : '',
      parametersJsonSchema: fn.parameters ?? { type: 'object', properties: {} },
    };
  });
  return {
    model,
    contents,
    config: {
      ...(system ? { systemInstruction: system } : {}),
      temperature: 0.5,
      maxOutputTokens: request.maxTokens ?? 2048,
      ...(declarations.length
        ? {
          tools: [{ functionDeclarations: declarations }],
          toolConfig: { functionCallingConfig: { mode: request.requireTools ? 'ANY' : 'AUTO' } },
        }
        : {}),
      ...(request.signal ? { abortSignal: request.signal } : {}),
    },
  };
}

function finishOf(reason: string): string {
  if (reason === 'MAX_TOKENS') return 'length';
  return 'stop';
}

export function googleComplete(client: GoogleClientLike, model: string): CompleteFn {
  return async (request) => {
    assertNotAborted(request.signal);
    let text = '';
    let finish = '';
    const calls: Array<{ id: string; name: string; arguments: string }> = [];
    let usage: { promptTokens: number; completionTokens: number; totalTokens: number } | undefined;
    try {
      const stream = (await client.models.generateContentStream(googleBody(request, model))) as AsyncIterable<Record<string, unknown>>;
      for await (const chunk of stream) {
        if (request.signal?.aborted) break;
        const candidates = Array.isArray(chunk.candidates) ? chunk.candidates : [];
        const candidate = candidates[0] && typeof candidates[0] === 'object' ? (candidates[0] as Record<string, unknown>) : null;
        if (!candidate) continue;
        if (typeof candidate.finishReason === 'string') finish = finishOf(candidate.finishReason);
        const content = candidate.content && typeof candidate.content === 'object' ? (candidate.content as Record<string, unknown>) : null;
        const parts = Array.isArray(content?.parts) ? content.parts : [];
        for (const raw of parts) {
          const part = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
          if (!part) continue;
          if (typeof part.text === 'string' && !part.thought) {
            text += part.text;
            request.onText?.(part.text);
          }
          const call = part.functionCall && typeof part.functionCall === 'object'
            ? (part.functionCall as Record<string, unknown>)
            : null;
          if (call) {
            calls.push({
              id: typeof call.id === 'string' ? call.id : `call-${calls.length}`,
              name: typeof call.name === 'string' ? call.name : '',
              arguments: JSON.stringify(call.args ?? {}),
            });
          }
        }
        const meta = chunk.usageMetadata && typeof chunk.usageMetadata === 'object'
          ? (chunk.usageMetadata as Record<string, unknown>)
          : null;
        const prompt = Number(meta?.promptTokenCount);
        const completion = Number(meta?.candidatesTokenCount);
        const total = Number(meta?.totalTokenCount);
        if ([prompt, completion, total].every(Number.isFinite)) {
          usage = { promptTokens: prompt, completionTokens: completion, totalTokens: total };
        }
      }
    } catch (error) {
      throw providerError(error);
    }
    if (calls.length) request.onDiscardText?.();
    const finalFinish = calls.length ? 'tool_calls' : (finish || 'stop');
    return completionOf({
      text,
      toolCalls: calls,
      finish: finalFinish,
      usage,
    });
  };
}
