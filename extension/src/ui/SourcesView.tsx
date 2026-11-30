import { useEffect, useState } from 'react';

import { Icon } from './Icon';
import {
  DEFAULT_SOURCE_RULES,
  loadSourceRules,
  normalizeHost,
  saveSourceRules,
  type SourcePolicy,
  type SourceRule,
} from '../sources/model';

const LABELS: Record<SourcePolicy, { en: string; tr: string }> = {
  normal: { en: 'Normal', tr: 'Normal' },
  boost: { en: 'Boost', tr: 'Öne çıkar' },
  block: { en: 'Block', tr: 'Engelle' },
};

export function SourcesView(props: { language: 'en' | 'tr' }) {
  const tr = props.language === 'tr';
  const [rules, setRules] = useState<SourceRule[]>(DEFAULT_SOURCE_RULES);
  const [draftHost, setDraftHost] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    void loadSourceRules().then(setRules);
  }, []);

  const persist = (next: SourceRule[]) => {
    setRules(next);
    void saveSourceRules(next);
  };

  const setPolicy = (host: string, policy: SourcePolicy) => {
    persist(rules.map((rule) => (rule.host === host ? { ...rule, policy } : rule)));
  };

  const addHost = () => {
    setError('');
    const host = normalizeHost(draftHost);
    if (!host) {
      setError(tr ? 'Geçerli bir alan adı girin (ör. otomobil.com).' : 'Enter a valid domain (e.g. consumerreports.org).');
      return;
    }
    if (rules.some((rule) => rule.host === host)) {
      setError(tr ? 'Bu site zaten listede.' : 'This site is already in the list.');
      return;
    }
    const next: SourceRule[] = [
      ...rules,
      {
        host,
        policy: 'boost',
        note: { en: 'Added by you', tr: 'Senin eklediğin' },
        custom: true,
      },
    ];
    persist(next);
    setDraftHost('');
  };

  const removeHost = (host: string) => {
    persist(rules.filter((rule) => rule.host !== host));
  };

  const counts = {
    boost: rules.filter((rule) => rule.policy === 'boost').length,
    block: rules.filter((rule) => rule.policy === 'block').length,
  };

  return (
    <main className="screen">
      <h1 className="screen-title">{tr ? 'Kaynakların' : 'Your sources'}</h1>
      <p className="screen-sub">
        {tr ? 'Engellenen siteler arama sonuçlarından çıkarılır; öne çıkarılanlar üstte değerlendirilir.' : 'Blocked sites are excluded from search results; boosted sites are prioritized.'}
      </p>
      <p className="faint">
        <b>{rules.length}</b> {tr ? 'kaynak' : 'sources'} · {counts.boost} {tr ? 'öne çıkarılan' : 'boosted'} · {counts.block} {tr ? 'engellenen' : 'blocked'}
      </p>
      <div className="card flush">
        <ul className="list">
          {rules.map((rule) => (
            <li className="src-row" key={rule.host}>
              <div className="src-top">
                <span className="lead" aria-hidden="true">{rule.host[0].toUpperCase()}</span>
                <div className="grow stack" style={{ gap: 2 }}>
                  <b className="title">{rule.host}</b>
                  <span className="sub">{tr ? rule.note.tr : rule.note.en}</span>
                </div>
                {rule.custom && (
                  <button
                    type="button"
                    className="icon-button tip"
                    data-tip={tr ? 'Listeden çıkar' : 'Remove'}
                    aria-label={tr ? `${rule.host} sitesini sil` : `Remove ${rule.host}`}
                    onClick={() => removeHost(rule.host)}
                  >
                    <Icon name="close" size={14} />
                  </button>
                )}
              </div>
              <div className="segmented src-seg" role="group" aria-label={`${rule.host}: ${tr ? 'kaynak kuralı' : 'source rule'}`}>
                {(['normal', 'boost', 'block'] as const).map((policy) => (
                  <button key={policy} type="button" aria-pressed={rule.policy === policy} onClick={() => setPolicy(rule.host, policy)}>
                    {LABELS[policy][props.language]}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <section className="card stack">
        <span className="label">{tr ? 'Site ekle' : 'Add a site'}</span>
        <div className="row">
          <input
            className="input grow"
            value={draftHost}
            onChange={(event) => setDraftHost(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addHost();
              }
            }}
            placeholder={tr ? 'ornek.com' : 'example.com'}
            aria-label={tr ? 'Site adresi' : 'Site domain'}
          />
          <button type="button" className="button small" onClick={addHost} disabled={!draftHost.trim()}>
            {tr ? 'Ekle' : 'Add'}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </section>
    </main>
  );
}
