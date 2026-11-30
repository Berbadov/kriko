/**
 * How much thinking and searching one turn is worth.
 *
 * The old dials were one number: thoroughness picked the search budget and the
 * model's reasoning effort was a fixed table. That spends as much on "hello" as
 * on "which of these two should I buy", and it spends it in the wrong place:
 * the calls that pick tools are latency-critical, while only the final
 * synthesis benefits from thinking hard. This module reads the signals the turn
 * already has — the resolved mode, the question's own words, whether it is a
 * follow-up or a screenshot read, the reader's depth, the plan's ceilings and
 * the answer length — and returns both budgets.
 *
 * The policy, first match wins:
 *
 * | Shape of the turn                                  | Tool effort | Synthesis  |
 * |----------------------------------------------------|-------------|------------|
 * | transform, static/cheap quick answer, chit-chat    | none        | none       |
 * | follow-up that names no new product                | low         | low        |
 * | screenshot reading                                 | low         | medium     |
 * | Shops                                              | low         | low        |
 * | Find                                               | low         | medium     |
 * | Research of a named product                        | low         | medium     |
 * | comparison (vs, yoksa, karsilastir) / Alternative  | low         | high       |
 *
 * Deep thoroughness (75 and above) raises both efforts one step; Light (25 and
 * below) lowers them one step. Tool-picking calls never go above low: a reader
 * watching a progress line will not wait for a search query to be reasoned
 * about. `maxTokens` grows with the synthesis effort because a thinking model
 * spends its completion budget on hidden reasoning first, and the visible answer
 * must still fit.
 *
 * The search budget scales with the same classes around the old thoroughness
 * curve (level 50 of Research still buys the seven lookups it bought before),
 * then it is clamped by the plan's retrieval ceiling, MAX_TOOL_CALLS and
 * MAX_RESULTS. A local-business question never owes fewer than three lookups.
 *
 * Pure and deterministic: same input, same plan, no clock and no network.
 */

import type { AnswerStyle } from './prompt';
import type { ResearchLimits } from './account';
import { classifyCheapQuestion, isTransformRequest } from './cheap-routing';
import { isChitChatQuestion, namesProduct } from './modeIntent';
import { localBusinessIntent } from './searchPlan';
import type { AskMode } from './modes';

/** How hard a model call thinks; the client's vocabulary, mapped per provider at the edges. */
export type ReasoningEffort = 'none' | 'low' | 'medium' | 'high';

/** The engine's hard ceilings, mirrored here so the plan can never exceed them. */
export const PLAN_MAX_TOOL_CALLS = 10;
export const PLAN_MAX_RESULTS = 5;

export interface TurnBudgetInput {
  /** The mode the turn runs in, already resolved from Auto; undefined keeps the old no-brief turn. */
  mode?: AskMode;
  question: string;
  /** Messages already in the thread. */
  historyLength?: number;
  /** A screenshot was read for this turn. */
  reading?: boolean;
  /** 0 low, 50 default, 100 high, already clamped by the plan (`allowedThoroughness`). */
  thoroughness?: number;
  /** Distinct sources the reader's preferences ask for, when they set one. */
  sourceTarget?: number;
  answerStyle?: AnswerStyle;
  /** Through the Kriko server: the plan's retrieval ceiling; null/undefined on own keys. */
  hostedLimits?: ResearchLimits | null;
  /** Products this phone remembers, for `namesProduct`. */
  catalog?: readonly string[];
}

export interface TurnBudgetPlan {
  /** The reasoning effort for tool-picking rounds; never above low. */
  effort: ReasoningEffort;
  /** The reasoning effort for the final answer. */
  synthesisEffort: ReasoningEffort;
  /** Output tokens for the final answer, thinking included. */
  maxTokens: number;
  budgetCalls: number;
  perSearch: number;
  searchFloor: number;
  evidenceTarget: number;
  /** Why this plan, in one line per decision, for tests and the step log. */
  reason: string[];
}

type Shape = 'quick' | 'follow-up' | 'screenshot' | 'shops' | 'find' | 'research' | 'comparison';

const EFFORT_RANK: Record<ReasoningEffort, number> = { none: 0, low: 1, medium: 2, high: 3 };
const RANK_EFFORT: readonly ReasoningEffort[] = ['none', 'low', 'medium', 'high'];

function effortAt(rank: number): ReasoningEffort {
  return RANK_EFFORT[Math.max(0, Math.min(RANK_EFFORT.length - 1, rank))];
}

/** Searches a shape owes at level 0, and how many more it gains by level 100. */
const SEARCH_BASE: Record<Shape, { calls: number; span: number }> = {
  // A quick answer searches nowhere; the two lookups exist for the case where
  // the quick model admits it cannot answer and the turn escalates to research.
  quick: { calls: 2, span: 2 },
  'follow-up': { calls: 1, span: 1 },
  screenshot: { calls: 2, span: 2 },
  shops: { calls: 2, span: 2 },
  find: { calls: 4, span: 4 },
  research: { calls: 4, span: 6 },
  comparison: { calls: 4, span: 7 },
};

const SYNTHESIS_EFFORT: Record<Shape, ReasoningEffort> = {
  quick: 'none',
  'follow-up': 'low',
  screenshot: 'medium',
  shops: 'low',
  find: 'medium',
  research: 'medium',
  comparison: 'high',
};

/** Output tokens by synthesis effort: enough for the hidden reasoning, then the answer. */
const SHORT_TOKENS: Record<ReasoningEffort, number> = { none: 800, low: 1_200, medium: 2_000, high: 3_000 };
const LONG_TOKENS: Record<ReasoningEffort, number> = { none: 1_600, low: 2_048, medium: 3_200, high: 4_200 };

/** "vs", "yoksa", "karsilastir", "compare": the reader is weighing two named things. */
const COMPARISON = /\b(?:vs\.?|versus|compare|compared|comparison|yoksa|karsilastir\w*|karşılaştır\w*)\b/;

function shapeOf(input: TurnBudgetInput): Shape {
  const question = input.question.trim();
  if (isTransformRequest(question)) return 'quick';
  if (question && !input.reading && classifyCheapQuestion(question) !== null) return 'quick';
  if (question && isChitChatQuestion(question)) return 'quick';
  if (input.reading) return 'screenshot';
  const named = namesProduct(question, input.catalog ?? []);
  if ((input.historyLength ?? 0) > 0 && !named && input.mode !== 'alternative' && !COMPARISON.test(question)) {
    return 'follow-up';
  }
  if (input.mode === 'shops') return 'shops';
  if (input.mode === 'alternative' || COMPARISON.test(question)) return 'comparison';
  if (input.mode === 'research') return 'research';
  // No mode is the engine's own research turn (a scan, a site review, a queued
  // job); only an explicit Find is a shopping turn.
  return input.mode === 'find' ? 'find' : 'research';
}

/**
 * The search floor a shape owes before it may answer: none for a quick answer,
 * one for a follow-up, the usual two otherwise, and three for a local business
 * whose first search usually lands on a corporate dealer list.
 */
function floorFor(shape: Shape, local: boolean, budgetCalls: number): number {
  const owed = shape === 'quick' ? 0 : shape === 'follow-up' ? 1 : local ? 3 : 2;
  return Math.max(0, Math.min(budgetCalls, owed));
}

/**
 * Plan one turn's thinking and searching from the signals `runTurn` already
 * holds. Every value is clamped here: the plan is safe to send to a provider.
 */
export function planTurnBudget(input: TurnBudgetInput): TurnBudgetPlan {
  const asked = Math.max(0, Math.min(100, Math.round(input.thoroughness ?? 50)));
  // A plan without Deep may not run deeper than Default, whatever the caller
  // passed: `allowedThoroughness` already does this, and the plan holds it too.
  const level = input.hostedLimits && !input.hostedLimits.deep ? Math.min(50, asked) : asked;
  const shape = shapeOf(input);
  const reason = [`${shape} at depth ${level}`];
  if (level !== asked) reason.push('the plan has no Deep; depth clamped to 50');

  const shift = level >= 75 ? 1 : level <= 25 ? -1 : 0;
  const synthesisRank = EFFORT_RANK[SYNTHESIS_EFFORT[shape]] + shift;
  const synthesisEffort = effortAt(synthesisRank);
  const effort = effortAt(Math.min(EFFORT_RANK[synthesisEffort], EFFORT_RANK.low));
  if (shift) reason.push(`${shift > 0 ? 'deep' : 'light'} depth ${shift > 0 ? 'raises' : 'lowers'} one step`);

  const style = input.answerStyle ?? 'short';
  const maxTokens = (style === 'short' ? SHORT_TOKENS : LONG_TOKENS)[synthesisEffort];

  const scale = SEARCH_BASE[shape];
  const local = (shape === 'research' || shape === 'find') && localBusinessIntent(input.question);
  let budgetCalls = scale.calls + Math.floor((level * scale.span) / 100);
  const target = Number.isFinite(input.sourceTarget) ? Math.max(1, Math.min(10, Math.floor(input.sourceTarget as number))) : 0;
  if (target) budgetCalls = Math.max(budgetCalls, Math.ceil(target / PLAN_MAX_RESULTS));
  const ceiling = input.hostedLimits ? Math.min(input.hostedLimits.retrievals, PLAN_MAX_TOOL_CALLS) : PLAN_MAX_TOOL_CALLS;
  const clamped = Math.min(ceiling, budgetCalls);
  if (clamped !== budgetCalls) reason.push(`plan ceiling cuts ${budgetCalls} lookups to ${clamped}`);
  budgetCalls = clamped;

  const perSearch = shape === 'quick'
    ? 2
    : Math.max(2, Math.min(
      PLAN_MAX_RESULTS,
      2 + Math.round((level * 3) / 100) + (shape === 'comparison' ? 1 : 0),
    ));
  const searchFloor = floorFor(shape, local, budgetCalls);
  const evidenceTarget = Math.min(6, Math.max(2, 2 + budgetCalls));

  reason.push(`tool effort ${effort}, synthesis ${synthesisEffort}, ${maxTokens} output tokens`);
  reason.push(`${budgetCalls} lookups, ${perSearch} results each, floor ${searchFloor}, evidence target ${evidenceTarget}`);

  return { effort, synthesisEffort, maxTokens, budgetCalls, perSearch, searchFloor, evidenceTarget, reason };
}
