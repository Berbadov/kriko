/**
 * The turn-scoped research controls the reader saves, and how a stored value is
 * made safe again on the next launch.
 *
 * Everything is validated, not trusted: the store survives an update that
 * retires a language code, and a hand-edited value must fall back to a choice
 * the engine can serve rather than reach a provider. A budget that is not a
 * whole amount in a listed currency means no limit, never a guessed currency.
 */

import { CURRENCIES, normalizeCurrencyChoice, type CurrencyChoice } from './currency';
import { isResearchLanguage } from './languages';
import { priceAmount } from './products';
import type { AnswerLanguage, ResearchLanguageCode, SourceLanguage } from './researchLanguage';

/** The currencies a budget can be stated in: a short list the reader can scan. */
export const BUDGET_CURRENCIES = CURRENCIES;

export type BudgetCurrency = (typeof BUDGET_CURRENCIES)[number];

/** The most a budget can be. Far above any real price; it only rejects junk. */
export const MAX_BUDGET = 100_000_000;

/** The most the reader will pay, as a whole amount in one currency. */
export interface ResearchBudget {
  max: number;
  currency: BudgetCurrency;
}

export interface ResearchPreferences {
  products: string[];
  sourceCount: number;
  includeIsolated: boolean;
  includeOneTimeIssues: boolean;
  sourceLanguage: SourceLanguage;
  answerLanguage: AnswerLanguage;
  /** Null, or missing in data saved before budgets existed, means no limit. */
  budget?: ResearchBudget | null;
  /** Used, refurbished and open-box listings alongside new ones. Off by default. */
  includeUsed: boolean;
  /** The currency prices are stated in; "auto" follows the phone's region. */
  currency: CurrencyChoice;
}

export const DEFAULT_RESEARCH_PREFERENCES: ResearchPreferences = {
  products: ['all'],
  sourceCount: 5,
  includeIsolated: false,
  includeOneTimeIssues: false,
  sourceLanguage: 'any',
  answerLanguage: 'auto',
  budget: null,
  includeUsed: false,
  currency: 'auto',
};

/** Narrow a stored string to a code `languages.ts` serves. */
function isKnownLanguageCode(value: string): value is ResearchLanguageCode {
  return isResearchLanguage(value);
}

/** A saved source language, or every language when it is no longer known. */
export function normalizeSourceLanguage(value: unknown): SourceLanguage {
  return typeof value === 'string' && (value === 'any' || isKnownLanguageCode(value)) ? value : 'any';
}

/** A saved answer language, or the question's own when it is no longer known. */
export function normalizeAnswerLanguage(value: unknown): AnswerLanguage {
  return typeof value === 'string' && (value === 'auto' || isKnownLanguageCode(value)) ? value : 'auto';
}

function isBudgetCurrency(value: string): value is BudgetCurrency {
  return (BUDGET_CURRENCIES as readonly string[]).includes(value);
}

/**
 * A saved budget that is a whole, positive amount no larger than `MAX_BUDGET`,
 * in a listed currency (matched without regard to case). Anything else is no
 * limit: a wrong amount or currency would mislead the ranking more than none.
 */
export function normalizeBudget(value: unknown): ResearchBudget | null {
  if (!value || typeof value !== 'object') return null;
  const saved = value as { max?: unknown; currency?: unknown };
  const amount = typeof saved.max === 'number' || typeof saved.max === 'string'
    ? Math.round(Number(saved.max))
    : Number.NaN;
  if (!Number.isFinite(amount) || amount < 1 || amount > MAX_BUDGET) return null;
  const currency = typeof saved.currency === 'string' ? saved.currency.trim().toUpperCase() : '';
  if (!isBudgetCurrency(currency)) return null;
  return { max: amount, currency };
}

/** An amount and, when one is written, its currency: "1500 TL", "$150", "2.5k eur". */
const MONEY = new RegExp(
  '(?<sym>[₺€$£])?\\s*(?<num>\\d{1,3}(?:[.,\\s]\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)\\s*(?<k>k(?![a-zçğıöşü]))?\\s*'
  + '(?<unit>₺|tl(?![a-zçğıöşü])|try(?![a-z])|liras?(?:ya|yı)?(?![a-zçğıöşü])|€|euros?(?![a-z])|eur(?![a-z])|\\$|usd(?![a-z])|dollars?(?![a-z])|£|gbp(?![a-z])|pounds?(?![a-z]))?',
  'giu',
);

/** Words that say "no more than" right before an amount. Strong ones need no currency. */
const STRONG_BEFORE = /(?:\bbudget|\bbütçe[a-zçğıöşü]*|\bbutce[a-z]*)[\s:=-]*(?:(?:of|is|around|about|max|maximum|up\s+to|en\s+fazla)\s+)*$/;
const WEAK_BEFORE = /(?:\b(?:up\s*to|upto|up|under|below|max|maximum|at\s+most|no\s+more\s+than|not\s+more\s+than|within|less\s+than|cheaper\s+than|en\s+fazla|maksimum)\b|<=?)[\s:]*(?:of\s+)?$/;
/** After the amount: Turkish "…'ye kadar", "altında", and English "or less". */
// Not `\b`: JavaScript does not count "ı" or "ç" as word characters, so it fails after "altı".
const KADAR_AFTER = /^\s*(?:['’]?\s*(?:y?[ea])?\s*kadar(?![a-zçğıöşü])|(?:ve\s+)?alt[ıi](?:nda|na)?(?![a-zçğıöşü])|['’]?\s*(?:y?[iıuü])\s+geçmesin|geçmesin)/;
const ENGLISH_AFTER = /^\s*(?:or\s+(?:less|under|below|lower)\b|and\s+(?:under|below|less)\b|max(?:imum)?\b|budget\b)/;

const UNIT_CURRENCY: [RegExp, BudgetCurrency][] = [
  [/^(?:₺|tl|try|lira)/, 'TRY'],
  [/^(?:€|eur)/, 'EUR'],
  [/^(?:\$|usd|dollar)/, 'USD'],
  [/^(?:£|gbp|pound)/, 'GBP'],
];

/**
 * The most the reader said they would pay, read from their own words:
 * "earbuds up to 1500 TL", "en fazla 2.000 TL", "under $150", "bütçem 800".
 *
 * A limit is only taken when a word that sets one stands beside the amount, and
 * an amount with no currency is only taken after "budget" or the Turkish
 * "…'e kadar", never after "up to" or "under" alone ("up to 3 hours"). The
 * currency is the one written, else `fallback`. Null when the text sets no limit.
 */
export function budgetFromText(text: string, fallback?: BudgetCurrency | null): ResearchBudget | null {
  const lower = text.toLowerCase();
  for (const match of lower.matchAll(MONEY)) {
    const groups = match.groups ?? {};
    const parsed = priceAmount(groups.num ?? '');
    if (parsed === null) continue;
    const amount = Math.round(parsed * (groups.k ? 1000 : 1));
    if (amount < 1) continue;
    const written = groups.unit || groups.sym || '';
    const index = match.index ?? 0;
    const before = lower.slice(Math.max(0, index - 40), index);
    const after = lower.slice(index + match[0].length, index + match[0].length + 40);
    const strong = STRONG_BEFORE.test(before);
    const kadar = KADAR_AFTER.test(after) && amount >= 50;
    const weak = WEAK_BEFORE.test(before) || ENGLISH_AFTER.test(after) || KADAR_AFTER.test(after);
    if (!(strong || kadar || (weak && written))) continue;
    const currency = UNIT_CURRENCY.find(([pattern]) => pattern.test(written))?.[1] ?? fallback;
    if (!currency) continue;
    const budget = normalizeBudget({ max: amount, currency });
    if (budget) return budget;
  }
  return null;
}

/**
 * The limit for this turn: the question's own, else one set in the last few
 * things the reader said ("a cheaper one" keeps the earlier limit), else none.
 */
export function budgetFromConversation(
  question: string,
  earlier: readonly string[],
  fallback?: BudgetCurrency | null,
): ResearchBudget | null {
  const own = budgetFromText(question, fallback);
  if (own) return own;
  for (const text of [...earlier].reverse().slice(0, 3)) {
    const found = budgetFromText(text, fallback);
    if (found) return found;
  }
  return null;
}

/** A whole amount with a no-break space between thousands: "1 500", "1 234 567". */
export function formatBudgetAmount(amount: number): string {
  return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function normalizeResearchPreferences(value: unknown): ResearchPreferences {
  if (!value || typeof value !== 'object') return { ...DEFAULT_RESEARCH_PREFERENCES };
  const saved = value as Partial<ResearchPreferences>;
  const products = Array.isArray(saved.products)
    ? [...new Set(saved.products.filter((item): item is string => typeof item === 'string' && item.trim().length > 0 && item.length <= 120).map((item) => item.trim()))].slice(0, 10)
    : DEFAULT_RESEARCH_PREFERENCES.products;
  const count = Number(saved.sourceCount);
  return {
    products: products.length ? products : [...DEFAULT_RESEARCH_PREFERENCES.products],
    sourceCount: Number.isFinite(count) ? Math.max(1, Math.min(10, Math.round(count))) : DEFAULT_RESEARCH_PREFERENCES.sourceCount,
    includeIsolated: saved.includeIsolated === true,
    includeOneTimeIssues: saved.includeOneTimeIssues === true,
    sourceLanguage: normalizeSourceLanguage(saved.sourceLanguage),
    answerLanguage: normalizeAnswerLanguage(saved.answerLanguage),
    budget: normalizeBudget(saved.budget),
    includeUsed: saved.includeUsed === true,
    currency: normalizeCurrencyChoice(saved.currency),
  };
}
