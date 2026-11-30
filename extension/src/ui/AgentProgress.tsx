import { useEffect, useState } from 'react';
import { orbStateForStage } from '@engine/orb';
import { STAGES, stageOf, visibleSteps, type StageKey } from '@engine/stages';
import type { Step } from '@engine/types';

import { AgentOrb } from './AgentOrb';
import { Icon } from './Icon';

const STAGE_TEXT: Record<StageKey, { en: string; tr: string }> = {
  think: { en: 'Plan', tr: 'Planla' },
  search: { en: 'Search', tr: 'Ara' },
  read: { en: 'Read', tr: 'Oku' },
  write: { en: 'Write', tr: 'Yaz' },
};

function useElapsed(since: number | null, active: boolean): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active || !since) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active, since]);
  if (!since) return '';
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function AgentProgress({
  steps,
  running,
  answering,
  startedAt,
  tr,
}: {
  steps: Step[];
  running: boolean;
  answering: boolean;
  startedAt?: number;
  tr: boolean;
}) {
  const [open, setOpen] = useState(false);
  const visible = visibleSteps(steps);
  const state = stageOf(steps, answering);
  const elapsed = useElapsed(startedAt ?? null, running);

  if (!running && !visible.length) return null;

  const orbState = running ? orbStateForStage(state.stage, state.stumbled) : 'idle';
  const fallback = state.stage === 'write'
    ? (tr ? 'Yanıt yazılıyor…' : 'Writing answer…')
    : state.stage === 'read'
      ? (tr ? 'Sayfalar okunuyor…' : 'Reading pages…')
      : state.stage === 'search'
        ? (tr ? 'Kaynaklar aranıyor…' : 'Searching sources…')
        : (tr ? 'Araştırma planlanıyor…' : 'Planning research…');
  const activeLine = state.latest?.text || fallback;

  const summaryParts = [
    state.searches > 0
      ? (tr ? `${state.searches} arama` : `${state.searches} search${state.searches === 1 ? '' : 'es'}`)
      : '',
    state.reads > 0
      ? (tr ? `${state.reads} sayfa okundu` : `${state.reads} page${state.reads === 1 ? '' : 's'} read`)
      : '',
  ].filter(Boolean);
  const summary = summaryParts.join(' · ')
    || (tr ? `${visible.length} adım` : `${visible.length} step${visible.length === 1 ? '' : 's'}`);

  return (
    <div className={`agent-progress${running ? ' is-running' : ''}`} role="status" aria-live="polite">
      <button
        type="button"
        className="agent-progress-head"
        onClick={() => visible.length > 0 && setOpen((v) => !v)}
        aria-expanded={visible.length > 0 ? open : undefined}
        disabled={!visible.length}
      >
        {running ? (
          <AgentOrb state={orbState} size={22} />
        ) : (
          <span className="agent-done-mark" aria-hidden="true">
            <Icon name="check" size={14} />
          </span>
        )}
        <span className="agent-progress-label">{running ? activeLine : summary}</span>
        {running && elapsed && <span className="agent-elapsed">{elapsed}</span>}
        {visible.length > 0 && (
          <Icon name="chevron" size={13} className={`agent-chev${open ? ' is-open' : ''}`} />
        )}
      </button>

      {running && (
        <div className="agent-stages" aria-hidden="true">
          {STAGES.map((stage) => {
            const current = state.stage === stage;
            const reached = state.reached.has(stage) && !current;
            return (
              <span
                key={stage}
                className={`agent-stage${current ? ' is-current' : reached ? ' is-done' : ''}`}
              >
                <span className="agent-stage-dot" />
                <span>{tr ? STAGE_TEXT[stage].tr : STAGE_TEXT[stage].en}</span>
              </span>
            );
          })}
        </div>
      )}

      {open && visible.length > 0 && (
        <div className="agent-step-list">
          {visible.slice(-10).map((step, idx) => (
            <div className={`agent-step-item is-${step.kind}`} key={step.id || idx}>
              <span className="agent-step-dot" aria-hidden="true" />
              <span>{step.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
