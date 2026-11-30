/**
 * Where a running turn is, as one of four stages a reader can follow:
 * thinking, searching, reading, writing.
 *
 * The stage is derived from the steps the run engine actually reported, never
 * from time, so a turn that goes back to searching after reading shows that
 * instead of pretending to move only forward. `reached` keeps every stage the
 * turn has been through, which is what the indicator fills in behind it.
 */

import type { Step } from './types';

export type StageKey = 'think' | 'search' | 'read' | 'write';

export const STAGES: readonly StageKey[] = ['think', 'search', 'read', 'write'];

export const STAGE_LABEL: Record<StageKey, string> = {
  think: 'Thinking',
  search: 'Searching',
  read: 'Reading',
  write: 'Writing',
};

export type StageState = {
  /** The stage the turn is in now. */
  stage: StageKey;
  /** Every stage the turn has been through, the current one included. */
  reached: Set<StageKey>;
  /** Searches run and pages read so far. */
  searches: number;
  reads: number;
  /** The last line of work worth showing, if any. */
  latest?: Step;
  /** The last step was a failure the turn is recovering from. */
  stumbled: boolean;
};

const WRITING = /Writing the answer|moving to the answer/;

/** Diagnostic lines are for the settings page, never the live indicator. */
export function visibleSteps(steps: Step[]): Step[] {
  return steps.filter((step) => !step.text.startsWith('diagnostic:'));
}

export function stageOf(steps: Step[], answering: boolean): StageState {
  const visible = visibleSteps(steps);
  const reached = new Set<StageKey>(['think']);
  let stage: StageKey = 'think';
  let searches = 0;
  let reads = 0;
  for (const step of visible) {
    if (step.kind === 'search') {
      stage = 'search';
      if (step.text.startsWith('Searching')) searches += 1;
    } else if (step.kind === 'fetch') {
      stage = 'read';
      if (step.text.startsWith('Reading')) reads += 1;
    } else if (step.kind === 'note' && WRITING.test(step.text)) {
      stage = 'write';
    }
    reached.add(stage);
  }
  if (answering) stage = 'write';
  reached.add(stage);
  const latest = visible[visible.length - 1];
  return { stage, reached, searches, reads, latest, stumbled: latest?.kind === 'error' };
}
