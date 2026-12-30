import { ProviderError, RequestAborted, type Completion, type ModelRequest, type ToolCall } from '@engine/providers';

export type CompleteFn = (request: ModelRequest) => Promise<Completion>;

export interface ToolCallAccumulator {
  calls: Map<number, ToolCall>;
  saw: boolean;
}

export function newToolCalls(): ToolCallAccumulator {
  return { calls: new Map(), saw: false };
}

export function addToolCall(
  state: ToolCallAccumulator,
  index: number,
  part: { id?: string; name?: string; arguments?: string },
): void {
  const call = state.calls.get(index) ?? { id: '', name: '', arguments: '' };
  if (part.id) call.id = part.id;
  if (part.name) call.name += part.name;
  if (part.arguments) call.arguments += part.arguments;
  state.calls.set(index, call);
}

export function toolCallList(state: ToolCallAccumulator): ToolCall[] {
  return [...state.calls.entries()].sort((a, b) => a[0] - b[0]).map(([, call]) => call);
}

export function completionOf(input: {
  text: string;
  toolCalls?: ToolCall[];
  finish?: string;
  usage?: Completion['usage'];
}): Completion {
  const finish = input.finish || (input.toolCalls?.length ? 'tool_calls' : 'stop');
  return {
    text: input.text,
    toolCalls: input.toolCalls ?? [],
    finish,
    ...(finish === 'length' ? { truncated: true } : {}),
    ...(input.usage ? { usage: input.usage } : {}),
  };
}

export function usageOf(value: unknown): Completion['usage'] | undefined {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  if (!raw) return undefined;
  const prompt = Number(raw.prompt_tokens ?? raw.promptTokens ?? raw.promptTokenCount ?? raw.input_tokens ?? raw.inputTokens);
  const completion = Number(raw.completion_tokens ?? raw.completionTokens ?? raw.candidatesTokenCount ?? raw.output_tokens ?? raw.outputTokens);
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return undefined;
  const totalCandidate = raw.total_tokens ?? raw.totalTokens ?? raw.totalTokenCount;
  const parsedTotal = totalCandidate !== undefined && totalCandidate !== null && totalCandidate !== '' ? Number(totalCandidate) : Number.NaN;
  const total = Number.isFinite(parsedTotal) ? parsedTotal : prompt + completion;
  return { promptTokens: prompt, completionTokens: completion, totalTokens: total };
}

export function providerError(error: unknown, signal?: AbortSignal): Error {
  if (error instanceof ProviderError || error instanceof RequestAborted) return error;
  const raw = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  if (signal?.aborted || raw.name === 'AbortError' || raw.name === 'APIUserAbortError') {
    return new RequestAborted();
  }
  const status = Number(raw.status);
  const message =
    (typeof raw.message === 'string' && raw.message) ||
    (typeof raw.error === 'object' && raw.error && typeof (raw.error as Record<string, unknown>).message === 'string'
      ? String((raw.error as Record<string, unknown>).message)
      : '') ||
    'The provider could not answer.';
  return new ProviderError(Number.isFinite(status) ? status : 0, message.slice(0, 300));
}

export function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new RequestAborted();
}

export function contentText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        const raw = part && typeof part === 'object' ? (part as Record<string, unknown>) : {};
        return typeof raw.text === 'string' ? raw.text : '';
      })
      .join('');
  }
  return '';
}
