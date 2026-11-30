/**
 * Follow-up options: the answer's own way of asking a question back.
 *
 * When the reader's intent is genuinely ambiguous, the agent ends its answer
 * with one line:
 *
 *   Options: the cheaper one | the one with a warranty | neither
 *
 * That line is a contract, not prose: it is stripped from the answer the reader
 * reads and turned into pressable chips, so clearing up an ambiguity is one tap
 * instead of typing a sentence. Anything that does not match the shape exactly
 * is left alone — a stray "Options:" in ordinary text must never eat a
 * paragraph.
 */

import { localBusinessIntent } from './searchPlan';

/** How many choices are offered; more than this is a menu, not a question. */
export const MAX_FOLLOWUPS = 4;

const OPTIONS_LINE = /^[ \t]*Options:[ \t]*(.+)$/im;

export type Followups = {
  /** The answer with the options line removed. */
  text: string;
  /** The choices, in the order the agent offered them. Empty when there are none. */
  options: string[];
};

const PLACE_FOLLOWUPS = [
  'What is the phone number?',
  'What are the opening hours?',
  'Other places nearby?',
  'Get directions',
];

/**
 * The chips offered when the answer wrote no Options line. A place answer gets
 * place questions; reliability and alternatives chips only suit a product.
 */
export function fallbackFollowups(question: string, answer: string, hasProducts: boolean): string[] {
  if (hasProducts) return ['Is it worth it?', 'Any known problems?', 'Cheaper alternatives'];
  if (localBusinessIntent(question) || localBusinessIntent(answer)) return PLACE_FOLLOWUPS;
  return ['What should I check before buying?', 'Any known problems?', 'What are the alternatives?'];
}

/** The answer split into what to read and what to offer. */
export function extractFollowups(answer: string): Followups {
  const match = OPTIONS_LINE.exec(answer);
  if (!match) return { text: answer, options: [] };
  const options = match[1]
    .split('|')
    .map((option) => option.trim())
    .filter((option) => option.length > 0 && option.length <= 80)
    .filter((option, index, all) => all.indexOf(option) === index)
    .slice(0, MAX_FOLLOWUPS);
  // A line that parsed to nothing usable is prose, not a question.
  if (options.length < 2) return { text: answer, options: [] };
  const text = `${answer.slice(0, match.index)}${answer.slice(match.index + match[0].length)}`
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
  return { text, options };
}
