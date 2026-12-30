import { DEFAULT_RESEARCH_PREFERENCES } from '@engine/researchPreferences';
import { normalizeCurrencyChoice } from '@engine/currency';
import { readListingTurn, runTurn, type ListingRead, type TurnRequest } from '@engine/providers';
import type { Message, Reading, Step, StepKind, TurnResult } from '@engine/types';

import { askModeOf, type ComposerMode } from '../ui/modes';
import { loadMagnetAccount } from '../account/magnet';
import type { Settings } from '../providers/types';
import { loadSourceRules } from '../sources/model';
import { buildKeys, turnDependencies } from './deps';
import { runChromeTurn } from './chrome-turn';
import type { StoredSession } from './session';

export interface TurnInput {
  question: string;
  history: Message[];
  mode: ComposerMode;
  settings: Settings;
  session: StoredSession | null;
  language: 'en' | 'tr';
  signal?: AbortSignal;
  reading?: Reading | null;
  onText?: (delta: string) => void;
  onDiscardText?: () => void;
  onSources?: (sources: TurnResult['sources']) => void;
  onStep?: (step: Step) => void;
}

export async function runKrikoTurn(input: TurnInput): Promise<TurnResult> {
  const sourceRules = await loadSourceRules().catch(() => []);
  const account = await loadMagnetAccount().catch(() => null);
  let stepCounter = 0;
  const emitStep = (kind: StepKind, text: string) => {
    input.onStep?.({
      id: `${Date.now().toString(36)}-${stepCounter++}`,
      kind,
      text,
      at: Date.now(),
    });
  };

  if (input.settings.route === 'chrome' || input.settings.route === 'agent' || input.settings.route === 'webai') {
    return runChromeTurn({
      question: input.question,
      history: input.history,
      settings: input.settings,
      session: input.session,
      language: input.language,
      signal: input.signal,
      onText: input.onText,
      onSources: input.onSources,
      onStep: emitStep,
      sourceRules,
      account,
    });
  }
  const deps = turnDependencies(input.settings, input.session, 'research', sourceRules, account);
  const request: TurnRequest = {
    keys: buildKeys(input.settings, input.session),
    history: input.history,
    question: input.question,
    reading: input.reading ?? null,
    askMode: askModeOf(input.mode),
    language: input.language,
    signal: input.signal,
    onText: input.onText,
    onDiscardText: input.onDiscardText,
    onSources: input.onSources,
    onStep: emitStep,
    researchPreferences: {
      ...DEFAULT_RESEARCH_PREFERENCES,
      currency: normalizeCurrencyChoice(input.settings.currency),
    },
  };
  return runTurn(request, deps);
}

export async function readPageScreenshot(
  settings: Settings,
  session: StoredSession | null,
  dataUrl: string,
): Promise<ListingRead> {
  const allowed = (settings.route === 'kriko' && Boolean(session?.token))
    || (settings.route === 'own' && settings.own.provider === 'mistral' && Boolean(settings.own.apiKey.trim()));
  if (!allowed) {
    throw new Error('Screenshot reading requires a Kriko session or your own Mistral API key.');
  }
  const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
  const mime = dataUrl.match(/^data:([^;]+);/)?.[1] ?? 'image/jpeg';
  return readListingTurn(base64, mime, buildKeys(settings, session));
}
