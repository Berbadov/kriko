import { useEffect, useState } from 'react';

import {
  DEFAULT_PRIORITIES,
  loadPriorities,
  prioritySummary,
  savePriorities,
  type PriorityLevel,
} from '../priorities/model';

const LEVEL_LABEL: Record<PriorityLevel, { en: string; tr: string }> = {
  0: { en: 'Off', tr: 'Kapalı' },
  1: { en: 'Normal', tr: 'Normal' },
  2: { en: 'High', tr: 'Yüksek' },
};

export function PrioritiesView(props: { language: 'en' | 'tr' }) {
  const tr = props.language === 'tr';
  const [priorities, setPriorities] = useState(DEFAULT_PRIORITIES);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void loadPriorities().then(setPriorities);
  }, []);

  const setLevel = (key: string, level: PriorityLevel) => {
    setPriorities((current) => {
      const next = current.map((priority) => (priority.key === key ? { ...priority, level } : priority));
      void savePriorities(next);
      return next;
    });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1400);
  };

  const reset = () => {
    const defaults = DEFAULT_PRIORITIES.map((item) => ({ ...item }));
    setPriorities(defaults);
    void savePriorities(defaults);
  };

  return (
    <main className="screen">
      <div className="spread">
        <h1 className="screen-title">{tr ? 'Önceliklerin' : 'Your priorities'}</h1>
        <span className="faint">{saved ? (tr ? 'Kaydedildi' : 'Saved') : prioritySummary(priorities, props.language)}</span>
      </div>
      <p className="screen-sub">
        {tr ? 'Karşılaştırmalarda hangi kriterlerin üstte yer alacağını belirler. Seçimler bu tarayıcıda saklanır.' : 'Controls which criteria sit first in comparisons. Choices stay in this browser.'}
      </p>
      <div className="card">
        {priorities.map((priority) => (
          <div className="criteria-row" key={priority.key}>
            <div className="criteria-copy">
              <b>{tr ? priority.tr : priority.en}</b>
              <span>{tr ? priority.hintTr : priority.hintEn}</span>
            </div>
            <div className="segmented" role="group" aria-label={`${tr ? priority.tr : priority.en}: ${tr ? 'önem' : 'importance'}`}>
              {([0, 1, 2] as const).map((level) => {
                const levelName = tr ? LEVEL_LABEL[level].tr : LEVEL_LABEL[level].en;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={priority.level === level}
                    aria-label={`${tr ? priority.tr : priority.en}: ${levelName}`}
                    title={levelName}
                    onClick={() => setLevel(priority.key, level)}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <button type="button" className="button ghost block" onClick={reset}>
        {tr ? 'Varsayılana dön' : 'Reset to defaults'}
      </button>
    </main>
  );
}
