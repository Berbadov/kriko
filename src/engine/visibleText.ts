/**
 * What a question looks like in the reader's bubble.
 *
 * Some turns are not typed by the reader: Compare, a deal check, a barcode
 * scan, an alternatives or review request. Their text is an instruction for the
 * model, and showing it in the chat put a page of procedure in a speech bubble.
 * A message may carry a short `displayText` written when it was made; older
 * messages that hold a known instruction are recognised here and replaced by
 * the same short label.
 */

import type { Message } from './types';

export type VisibleDisplay = {
  /** The line the bubble shows, in English for a legacy label (the caller translates it). */
  text: string;
  /** Product or seller names worth keeping beside the label. */
  chips?: string[];
};

/** A product list as a compare prompt writes it: "A, B and C". */
function splitNames(list: string): string[] {
  return list
    .split(/,\s*|\s+and\s+|\s+ile\s+/i)
    .map((name) => name.trim())
    .filter(Boolean)
    .slice(0, 4);
}

function quoted(text: string, pattern: RegExp): string {
  const match = pattern.exec(text);
  return match?.[1]?.trim() ?? '';
}

/**
 * The short label for a known instruction, or null when the text is the
 * reader's own words. Order matters: a compare prompt also contains the word
 * "Compare".
 */
export function promptDisplay(text: string): VisibleDisplay | null {
  const flat = text.replace(/\r/g, '').trim();
  if (!flat) return null;

  if (/The first column is headed "Spec"|Answer with one comparison table first/.test(flat)) {
    const names = splitNames(quoted(flat, /^Compare ([^\n]+)\./m));
    return { text: 'Compare these products', ...(names.length > 1 ? { chips: names } : {}) };
  }
  if (/^Is this a good deal\?/.test(flat) || /Verdict: <Great deal/.test(flat)) {
    return { text: 'Is this a good deal?' };
  }
  const alternative = quoted(flat, /^What should I buy instead of the product named "([^"]+)"/);
  if (alternative || /^What should I buy instead of the product named/.test(flat)) {
    return { text: 'What to buy instead', ...(alternative ? { chips: [alternative] } : {}) };
  }
  const reviewed = quoted(flat, /^Check the customer reviews for the product named "([^"]+)"/);
  if (reviewed || /^Check the customer reviews for the product named/.test(flat)) {
    return { text: 'Check the reviews', ...(reviewed ? { chips: [reviewed] } : {}) };
  }
  const merchant = quoted(flat, /^Investigate the credibility of the merchant at (\S+)/);
  if (merchant || /^Investigate the credibility of the merchant at/.test(flat)) {
    return { text: 'Check this seller', ...(merchant ? { chips: [merchant.replace(/[.,]$/, '')] } : {}) };
  }
  if (/^Identify the product behind GTIN /.test(flat)) {
    return { text: 'Identify this product code' };
  }
  if (/^A QR code on the box/.test(flat)) {
    return { text: 'Check this QR code' };
  }
  if (/^The reader shared a product image\./.test(flat)) {
    return { text: 'What should I know about this product?' };
  }
  return null;
}

/** What the reader sees for a user message: its own label, a recognised one, or its words. */
export function visibleDisplay(message: Pick<Message, 'text' | 'displayText' | 'displayChips'>): VisibleDisplay {
  if (message.displayText !== undefined) {
    return { text: message.displayText, chips: message.displayChips };
  }
  return promptDisplay(message.text) ?? { text: message.text };
}

/** The visible question as one line; empty when the bubble is only a product card. */
export function visibleQuestion(message: Pick<Message, 'text' | 'displayText' | 'displayChips'> | undefined): string {
  return message ? visibleDisplay(message).text.trim() : '';
}
