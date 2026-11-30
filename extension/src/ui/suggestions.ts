import { createSuggester, type Suggestion } from '@engine/suggest';

import { CATALOG_INDEX } from '../catalog/loader';
import type { Message } from '@engine/types';

const suggester = createSuggester(CATALOG_INDEX);

export function suggestionsFor(input: string, language: 'en' | 'tr', messages: Message[]): Suggestion[] {
  const history = messages
    .filter((message) => message.role === 'user' && message.text.trim())
    .slice(-8)
    .map((message) => ({ text: message.text, at: message.createdAt }));
  return suggester.suggest(input, { language, history, limit: 6 });
}
