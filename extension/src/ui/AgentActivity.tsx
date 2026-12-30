import { useEffect, useState } from 'react';
import { STAGES, stageOf, type StageKey } from '@engine/stages';
import { orbStateForStage } from '@engine/orb';
import { isInternalNote, stepText } from '@engine/steps';
import type { Step } from '@engine/types';

import { AgentOrb } from './AgentOrb';
import { Icon } from './Icon';

const STAGE_COPY: Record<StageKey, { en: string; tr: string }> = {
  think: { en: 'Plan', tr: 'Planla' },
  search: { en: 'Search', tr: 'Ara' },
  read: { en: 'Read', tr: 'Oku' },
  write: { en: 'Write', tr: 'Yaz' },
};

function useElapsed(since: number, running: boolean): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [running]);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function AgentActivity({
  steps,
  running,
  answering,
  since,
  tr,
}: {
  steps: Step[];
  running: boolean;
  answering: boolean;
  since: number;
  tr: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = steps.filter((step) => !isInternalNote(step.text));
  const state = stageOf(steps, answering);
  const elapsed = useElapsed(since, running);
  const orbState = running ? orbStateForStage(state.stage, state.stumbled) : 'idle';

  const summaryParts = [
    state.searches > 0
      ? (tr ? `${state.searches} arama` : `${state.searches} search${state.searches === 1 ? '' : 'es'}`)
      : '',
    state.reads > 0
      ? (tr ? `${state.reads} sayfa okundu` : `${state.reads} page${state.reads === 1 ? '' : 's'} read`)
      : '',
  ].filter(Boolean);

  const liveHeadline = state.latest
    ? stepText(state.latest.text)
    : answering
      ? (tr ? 'Yanıt hazırlanıyor…' : 'Writing the answer…')
      : state.stage === 'search'
        ? (tr ? 'Kaynaklar aranıyor…' : 'Searching sources…')
        : state.stage === 'read'
          ? (tr ? 'Sayfalar okunuyor…' : 'Reading pages…')
          : (tr ? 'Araştırma planlanıyor…' : 'Working out what to check…');

  const settledHeadline = summaryParts.length
    ? summaryParts.join(' · ')
    : (tr ? `${visible.length} adım` : `${visible.length} ${visible.length === 1 ? 'step' : 'steps'}`);

  if (!running && !visible.length) return null;

  return (
    <div className={`agent-activity${running ? ' is-live' : ''}`}>
      {running ? (
        <div className="agent-live-card">
          <div className="agent-live-top">
            <AgentOrb state={orbState} size={26} running />
            <div className="agent-live-copy">
              <span className="agent-live-action" role="status" aria-live="polite">{liveHeadline}</span>
              <div className="agent-stage-rail" aria-label={tr ? 'Aşamalar' : 'Stages'}>
                {STAGES.map((key) => {
                  const active = key === state.stage;
                  const reached = state.reached.has(key);
                  return (
                    <span
                      key={key}
                      className={`agent-stage-pill${active ? ' is-active' : reached ? ' is-done' : ''}`}
                    >
                      {STAGE_COPY[key][tr ? 'tr' : 'en']}
                    </span>
                  );
                })}
              </div>
            </div>
            <span className="agent-elapsed" aria-hidden="true">{elapsed}</span>
          </div>
          {visible.length > 0 && (
            <div className="agent-live-trail">
              {visible.slice(-3).map((step, index, arr) => {
                const isLast = index === arr.length - 1;
                return (
                  <div className={`agent-trail-row${isLast ? ' is-current' : ''}${step.kind === 'error' ? ' is-error' : ''}`} key={step.id || `${step.at}-${index}`}>
                    <span className="agent-trail-dot" aria-hidden="true" />
                    <span>{stepText(step.text)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="agent-summary">
          <button
            type="button"
            className="agent-summary-head"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            <AgentOrb state="idle" size={16} running={false} />
            <span className="agent-summary-label">{settledHeadline}</span>
            <Icon name="chevron" size={13} className={`agent-chev${expanded ? ' is-open' : ''}`} />
          </button>
          {expanded && visible.length > 0 && (
            <div className="agent-summary-log">
              {visible.map((step, index) => (
                <div className={`agent-trail-row${step.kind === 'error' ? ' is-error' : ''}`} key={step.id || `${step.at}-${index}`}>
                  <span className="agent-trail-dot" aria-hidden="true" />
                  <span>{stepText(step.text)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
