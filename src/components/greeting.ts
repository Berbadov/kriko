/**
 * The home screen's one line, chosen by the hour. Pure, so the four bands and
 * both languages are tested without a clock.
 */

import { tr, type Language } from '../i18n';

/** 06–12 morning, 12–18 afternoon, 18–23 evening, 23–06 night. */
export function greetingKey(date: Date): string {
  const hour = date.getHours();
  if (hour >= 6 && hour < 12) return 'Good morning. What are you checking?';
  if (hour >= 12 && hour < 18) return 'An afternoon check does some good.';
  if (hour >= 18 && hour < 23) return 'It’s evening. What’s the product on your mind?';
  return 'Shopping at midnight?';
}

export function greetingFor(date: Date, language: Language): string {
  return tr(greetingKey(date), language);
}
