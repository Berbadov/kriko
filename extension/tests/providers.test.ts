import { describe, expect, it, vi } from 'vitest';
import type { ModelRequest } from '@engine/providers';

import { anthropicBody, anthropicComplete, type AnthropicClientLike } from '../src/providers/anthropic';
import { googleBody, googleComplete, type GoogleClientLike } from '../src/providers/google';
import { mistralBody, mistralComplete, type MistralClientLike } from '../src/providers/mistral';
import { openAIComplete, openAIRequestBody, type OpenAIClientLike } from '../src/providers/openai';

const CUSTOM_REQUEST: ModelRequest = {
  apiKey: 'k',
  messages: [
    { role: 'system', content: 'You are Kriko.' },
    { role: 'user', content: 'Samsung A55 alınır mı?' },
    {
      role: 'assistant',
      content: null,
      tool_calls: [{ id: 'call-1', function: { name: 'search', arguments: '{"query":"A55 problems"}' } }],
    },
    { role: 'tool', tool_call_id: 'call-1', content: '{"hits":[]}' },
  ],
  tools: [{
    type: 'function',
    function: {
      name: 'search',
      description: 'Search the web.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
  }],
  requireTools: true,
  timeoutMs: 1000,
};

describe('OpenAI-compatible adapter', () => {
  it('maps messages, tools and choice into the engine completion', async () => {
    const create = vi.fn().mockImplementation(async function* () {
      yield { choices: [{ index: 0, delta: { content: 'Kaynak ' } }] };
      yield { choices: [{ index: 0, delta: { content: '[1] diyor.' }, finish_reason: 'stop' }] };
      yield { choices: [], usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 } };
    });
    const client = { chat: { completions: { create } } } as unknown as OpenAIClientLike;
    const onText = vi.fn();
    const result = await openAIComplete(client, 'gpt-5-mini')({ ...CUSTOM_REQUEST, onText });
    expect(onText.mock.calls.map(([delta]) => delta).join('')).toBe('Kaynak [1] diyor.');
    expect(result).toMatchObject({ text: 'Kaynak [1] diyor.', finish: 'stop', usage: { totalTokens: 14 } });
    const body = create.mock.calls[0][0];
    expect(body).toMatchObject({ model: 'gpt-5-mini', stream: true, tool_choice: 'required' });
    expect(body.messages[1]).toEqual({ role: 'user', content: 'Samsung A55 alınır mı?' });
  });

  it('collects streamed tool calls and discards prose', async () => {
    const create = vi.fn().mockImplementation(async function* () {
      yield { choices: [{ delta: { content: 'Let me search. ' } }] };
      yield { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'search', arguments: '{"query"' } }] } }] };
      yield { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: ':"A55"}' } }] }, finish_reason: 'tool_calls' }] };
    });
    const client = { chat: { completions: { create } } } as unknown as OpenAIClientLike;
    const onDiscard = vi.fn();
    const result = await openAIComplete(client, 'gpt-5-mini')({ ...CUSTOM_REQUEST, onDiscardText: onDiscard });
    expect(onDiscard).toHaveBeenCalledOnce();
    expect(result.toolCalls).toEqual([{ id: 'c1', name: 'search', arguments: '{"query":"A55"}' }]);
    expect(result.finish).toBe('tool_calls');
  });

  it('keeps the provider body OpenAI shaped', () => {
    expect(openAIRequestBody(CUSTOM_REQUEST, 'm')).toMatchObject({ model: 'm', tool_choice: 'required' });
  });
});

describe('Mistral adapter', () => {
  it('maps camelCase tool calls and usage', async () => {
    const stream = vi.fn().mockImplementation(async function* () {
      yield { data: { choices: [{ delta: { content: 'Sorun ' } }] } };
      yield { data: { choices: [{ delta: { toolCalls: [{ index: 0, id: 'c9', function: { name: 'search', arguments: { query: 'A55' } } }] } }] } };
      yield { data: { choices: [{ delta: {}, finishReason: 'tool_calls' }], usage: { promptTokens: 8, completionTokens: 2, totalTokens: 10 } } };
    });
    const client = { chat: { stream } } as unknown as MistralClientLike;
    const result = await mistralComplete(client, 'mistral-small-2603')(CUSTOM_REQUEST);
    expect(result.toolCalls[0]).toMatchObject({ id: 'c9', name: 'search', arguments: '{"query":"A55"}' });
    expect(result.usage).toEqual({ promptTokens: 8, completionTokens: 2, totalTokens: 10 });
    expect(stream.mock.calls[0][0] as Record<string, unknown>).toMatchObject({ model: 'mistral-small-2603', toolChoice: 'required' });
  });

  it('keeps the tool call id in tool messages', () => {
    const body = mistralBody(CUSTOM_REQUEST, 'm') as { messages: Array<Record<string, unknown>> };
    expect(body.messages[3]).toMatchObject({ role: 'tool', toolCallId: 'call-1' });
  });
});

describe('Anthropic adapter', () => {
  it('lifts the system prompt, enables streaming, and maps tools to input_schema', () => {
    const body = anthropicBody(CUSTOM_REQUEST, 'claude-sonnet-4-5') as Record<string, any>;
    expect(body.stream).toBe(true);
    expect(body.system).toBe('You are Kriko.');
    expect(body.tools).toEqual([{ name: 'search', description: 'Search the web.', input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }]);
    expect(body.tool_choice).toEqual({ type: 'any' });
    expect(body.messages[2]).toMatchObject({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'call-1', content: '{"hits":[]}' }],
    });
  });

  it('reads text and tool_use events from the SDK stream', async () => {
    const create = vi.fn().mockImplementation(async function* () {
      yield { type: 'message_start', message: { usage: { input_tokens: 12 } } };
      yield { type: 'content_block_start', index: 0, content_block: { type: 'text' } };
      yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Kaynak [1].' } };
      yield { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } };
    });
    const client = { messages: { create } } as unknown as AnthropicClientLike;
    const result = await anthropicComplete(client, 'claude-sonnet-4-5')(CUSTOM_REQUEST);
    expect(result).toMatchObject({ text: 'Kaynak [1].', finish: 'stop', usage: { promptTokens: 12, completionTokens: 5, totalTokens: 17 } });
  });

  it('collects streamed tool JSON', async () => {
    const create = vi.fn().mockImplementation(async function* () {
      yield { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tool-1', name: 'search' } };
      yield { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"query":"A55"}' } };
      yield { type: 'message_delta', delta: { stop_reason: 'tool_use' } };
    });
    const client = { messages: { create } } as unknown as AnthropicClientLike;
    const result = await anthropicComplete(client, 'm')(CUSTOM_REQUEST);
    expect(result.toolCalls).toEqual([{ id: 'tool-1', name: 'search', arguments: '{"query":"A55"}' }]);
    expect(result.finish).toBe('tool_calls');
  });
});

describe('Google adapter', () => {
  it('maps tools to parametersJsonSchema and tool results to functionResponse', () => {
    const body = googleBody(CUSTOM_REQUEST, 'gemini-2.5-flash') as Record<string, any>;
    expect(body.config.systemInstruction).toBe('You are Kriko.');
    expect(body.config.tools[0].functionDeclarations[0]).toMatchObject({
      name: 'search',
      parametersJsonSchema: { type: 'object', properties: { query: { type: 'string' } } },
    });
    expect(body.config.toolConfig.functionCallingConfig.mode).toBe('ANY');
    const toolTurn = body.contents.find((content: Record<string, any>) => content.parts?.[0]?.functionResponse);
    expect(toolTurn.parts[0].functionResponse.name).toBe('search');
  });

  it('reads text, function calls and usage from the stream', async () => {
    const generateContentStream = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ text: 'İki ' }] } }] };
      yield { candidates: [{ content: { parts: [{ text: 'bulgu [1].' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 6, totalTokenCount: 26 } };
    });
    const client = { models: { generateContentStream } } as unknown as GoogleClientLike;
    const result = await googleComplete(client, 'gemini-2.5-flash')(CUSTOM_REQUEST);
    expect(result).toMatchObject({ text: 'İki bulgu [1].', finish: 'stop', usage: { totalTokens: 26 } });
  });

  it('returns function calls as engine tool calls', async () => {
    const generateContentStream = vi.fn().mockImplementation(async function* () {
      yield { candidates: [{ content: { parts: [{ functionCall: { name: 'search', args: { query: 'A55' } } }] }, finishReason: 'STOP' }] };
    });
    const client = { models: { generateContentStream } } as unknown as GoogleClientLike;
    const result = await googleComplete(client, 'm')(CUSTOM_REQUEST);
    expect(result.toolCalls).toEqual([{ id: 'call-0', name: 'search', arguments: '{"query":"A55"}' }]);
    expect(result.finish).toBe('tool_calls');
  });
});
