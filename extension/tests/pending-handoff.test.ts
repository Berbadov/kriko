import { describe, expect, it } from 'vitest';

import { PENDING_TAKEOVER_MS, pendingDecision } from '../src/ui/pending';

const handoff = (over: Record<string, unknown> = {}) => ({
  question: 'Should I buy the Arc A770? What is known to go wrong?',
  product: { key: 'arc a770', title: 'Arc A770', url: 'https://www.trendyol.com/arc-a770-p-11' },
  at: Date.now(),
  ...over,
});

describe('pending handoff takeover', () => {
  it('a visible panel that was just opened takes the handoff', () => {
    expect(pendingDecision(handoff(), Date.now(), true)).toBe('take');
  });

  it('a hidden surface never swallows the handoff, so the opened panel gets it', () => {
    // The first-run tab the background opened on install keeps an App alive in
    // the background; its storage listener used to consume the K's handoff and
    // the floating panel opened empty.
    expect(pendingDecision(handoff(), Date.now(), false)).toBe('leave');
  });

  it('a visible panel drops a handoff too old to be its own', () => {
    expect(pendingDecision(handoff({ at: Date.now() - PENDING_TAKEOVER_MS - 1 }), Date.now(), true)).toBe('drop');
    expect(pendingDecision(handoff({ at: Date.now() - 1000 }), Date.now(), true)).toBe('take');
  });

  it('leaves records without a usable question alone', () => {
    expect(pendingDecision(undefined, Date.now(), true)).toBe('leave');
    expect(pendingDecision({ question: '   ', at: Date.now() }, Date.now(), true)).toBe('leave');
    expect(pendingDecision({ product: { title: 'x' } }, Date.now(), true)).toBe('leave');
  });
});
