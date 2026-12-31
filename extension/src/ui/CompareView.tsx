import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Step } from '@engine/types';
import { cleanOutboundUrl } from '@engine/outboundUrl';

import type { StoredSession } from '../engine-bridge/session';
import type { PageReadResult } from '../lib/messaging';
import { sendMessage } from '../lib/messaging';
import { analyzeComparison } from '../compare/analyze';
import { enrichCompareItem } from '../compare/enrich';
import {
  addCompareItem,
  loadCompareVerdict,
  makeItem,
  moveCompareItem,
  removeCompareItem,
  saveCompareVerdict,
  writeCompareItems,
  type CompareItem,
  type CompareVerdict,
} from '../compare/store';
import { DEFAULT_PRIORITIES, loadPriorities, orderedPriorities, type Priority } from '../priorities/model';
import type { Settings } from '../providers/types';
import { listThreads, type ThreadRecord } from '../storage/threads';
import { AffiliateNote, ShopLink } from './ShopLink';
import { AgentActivity } from './AgentActivity';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Suggestions } from './SuggestionList';
import { suggestionsFor } from './suggestions';

const money = (item: CompareItem) => [item.price, item.currency].filter(Boolean).join(' ');

export function parseComparePrice(raw: unknown): number | null {
  const cleaned = String(raw ?? '').replace(/[^\d.,]/g, '');
  if (!cleaned) return null;
  const match = cleaned.match(/\d[\d.,]*/);
  if (!match) return null;
  let token = match[0].replace(/^[.,]+|[.,]+$/g, '');
  if (!token) return null;
  const lastComma = token.lastIndexOf(',');
  const lastDot = token.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) token = token.replace(/\./g, '').replace(',', '.');
    else token = token.replace(/,/g, '');
  } else if (lastComma !== -1) {
    const parts = token.split(',');
    const tail = parts[parts.length - 1];
    token = parts.length > 2 || tail.length === 3 ? token.replace(/,/g, '') : `${parts.slice(0, -1).join('')}.${tail}`;
  } else if (lastDot !== -1) {
    const parts = token.split('.');
    const tail = parts[parts.length - 1];
    token = parts.length > 2 || tail.length === 3 ? token.replace(/\./g, '') : token;
  }
  const value = Number(token);
  return Number.isFinite(value) ? value : null;
}

function priceValue(item: CompareItem): number | null {
  return parseComparePrice(item.price);
}

const normTitle = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

function statusOf(value: string): 'ok' | 'bad' | 'unknown' | 'plain' {
  if (!value.trim() || /^(—|-|n\/a|yok|bilinmiyor|unknown|no)$/i.test(value.trim())) return 'unknown';
  if (/\b(yok|yoktur|değil|degil|no |none|not |unknown|bilinmiyor)\b/i.test(value)) return 'unknown';
  if (/\b(var|evet|yes|mevcut|included|present)\b/i.test(value)) return 'ok';
  return 'plain';
}

export function CompareView(props: {
  settings: Settings;
  session: StoredSession | null;
  onSession?: (session: StoredSession) => void;
  items: CompareItem[];
  setItems: (items: CompareItem[]) => void;
  onOpenPopup: () => void;
  onAskCompare?: (question: string) => void;
}) {
  const tr = props.settings.language === 'tr';
  const [page, setPage] = useState<PageReadResult | null>(null);
  const [threads, setThreads] = useState<ThreadRecord[]>([]);
  const [savedPriorities, setSavedPriorities] = useState<Priority[]>(DEFAULT_PRIORITIES);
  const [verdict, setVerdict] = useState<CompareVerdict | null>(null);
  const [focusNote, setFocusNote] = useState('');
  const [query, setQuery] = useState('');
  const [pick, setPick] = useState(-1);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const [added, setAdded] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeSteps, setAnalyzeSteps] = useState<Step[]>([]);
  const [analyzeStart, setAnalyzeStart] = useState(0);
  const [analyzeError, setAnalyzeError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void sendMessage<PageReadResult>({ type: 'page:read' }).then(setPage).catch(() => undefined);
    void listThreads().then((list) => setThreads(list.slice(0, 6)));
    void loadPriorities().then(setSavedPriorities);
    void loadCompareVerdict().then(setVerdict);
    return () => { abortRef.current?.abort(); };
  }, []);

  const suggestions = useMemo(
    () => (query.trim() && !suggestionsDismissed ? suggestionsFor(query, props.settings.language, []) : []),
    [query, suggestionsDismissed, props.settings.language],
  );

  const handleQueryKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && suggestions.length) {
      event.preventDefault();
      setPick((current) => (current + 1) % suggestions.length);
      return;
    }
    if (event.key === 'ArrowUp' && suggestions.length) {
      event.preventDefault();
      setPick((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
      return;
    }
    if (event.key === 'Escape' && suggestions.length) {
      event.preventDefault();
      event.stopPropagation();
      setSuggestionsDismissed(true);
      setPick(-1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (pick >= 0 && suggestions[pick]) addTyped(suggestions[pick].text);
      else addTyped(query);
    }
  };

  const invalidateVerdict = () => {
    setVerdict(null);
    void saveCompareVerdict(null);
  };

  const add = async (item: CompareItem) => {
    const enriched = await enrichCompareItem(item, props.settings.language);
    const next = await addCompareItem(props.items, enriched);
    props.setItems(next);
    invalidateVerdict();
    setQuery('');
    setPick(-1);
    setSuggestionsDismissed(false);
    const full = next.length >= 3;
    setAdded(full ? (tr ? 'Üç ürün dolu; birini çıkar.' : 'Three products is the limit; remove one.') : '');
  };

  const addTyped = (text: string) => {
    const title = text.trim();
    if (!title) return;
    void add(makeItem({ title, url: '', host: '' }));
  };

  const addPage = () => {
    const product = page?.product;
    if (!product) return;
    void add(makeItem({
      title: product.title,
      price: product.price,
      currency: product.currency,
      host: product.host,
      url: product.url,
    }));
  };

  const addThread = (thread: ThreadRecord) => {
    const source = thread.messages.find((message) => message.role === 'assistant' && message.sources?.length)?.sources?.[0];
    void add(makeItem({
      title: thread.title || thread.messages.find((message) => message.role === 'user')?.text || (tr ? 'Kayıtlı kontrol' : 'Saved check'),
      url: source?.url ?? '',
      host: source?.host ?? '',
      price: source?.productPrice ?? '',
    }));
  };

  const runLiveCompare = async () => {
    if (props.items.length < 2 || analyzing) return;
    setAnalyzing(true);
    setAnalyzeError('');
    setAnalyzeSteps([]);
    setAnalyzeStart(Date.now());
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const outcome = await analyzeComparison({
        items: props.items,
        priorities: savedPriorities,
        focusNote,
        settings: props.settings,
        session: props.session,
        onSession: props.onSession,
        onStep: (step) => setAnalyzeSteps((prev) => [...prev, step]),
        signal: controller.signal,
      });
      const written = await writeCompareItems(outcome.items);
      props.setItems(written);
      setVerdict(outcome.verdict);
      void saveCompareVerdict(outcome.verdict);
      if (outcome.error) setAnalyzeError(outcome.error);
    } catch (failure) {
      setAnalyzeError(failure instanceof Error ? failure.message : (tr ? 'Karşılaştırma başarısız.' : 'Comparison failed.'));
    } finally {
      setAnalyzing(false);
      abortRef.current = null;
    }
  };

  const rows = useMemo(() => {
    const labels: string[] = [];
    for (const item of props.items) {
      for (const row of item.criteria ?? []) {
        if (!labels.some((label) => label.toLowerCase() === row.label.toLowerCase())) labels.push(row.label);
      }
    }
    return labels.slice(0, 8);
  }, [props.items]);

  const priorities = useMemo(
    () => orderedPriorities(savedPriorities)
      .filter((row) => row.level > 0)
      .slice(0, 4)
      .map((row) => (tr ? row.tr : row.en)),
    [savedPriorities, tr],
  );

  const leadingTitle = useMemo(() => {
    if (verdict?.winnerTitle) return verdict.winnerTitle;
    let best: { title: string; value: number } | null = null;
    let tied = false;
    for (const item of props.items) {
      const value = priceValue(item);
      if (value === null) continue;
      if (!best || value < best.value) {
        best = { title: item.title, value };
        tied = false;
      } else if (value === best.value) {
        tied = true;
      }
    }
    return best && !tied ? best.title : '';
  }, [props.items, verdict]);

  const askFollowUp = () => {
    if (!props.onAskCompare || props.items.length < 2) return;
    const names = props.items.map((item) => item.title).join(tr ? ' ile ' : ' vs ');
    props.onAskCompare(
      tr
        ? `${names} karşılaştırmasında dikkat etmem gereken kullanım farkları ve kronik arıza olasılıkları neler?`
        : `Follow up on comparing ${names}: which trade-offs or chronic faults matter most?`,
    );
  };

  if (props.items.length < 2) {
    return (
      <main className="screen compare-screen">
        <div className="stack">
          <h1 className="screen-title">{tr ? 'Karşılaştır' : 'Compare'}</h1>
          <p className="screen-sub">
            {tr
              ? 'İki ürün ekle; Kriko web kaynaklarını tarayıp bilinen sorunlar, güvenlik, fiyat ve kriterleri yan yana getirsin.'
              : 'Add two products and Kriko will research known faults, safety, price and criteria side by side.'}
          </p>
        </div>

        <div className="compare-slots">
          {[0, 1, 2].map((slot) => {
            const item = props.items[slot];
            return (
              <div className={`compare-slot${item ? ' full' : ''}`} key={item?.id ?? slot}>
                <span>{item?.title ?? (tr ? `Ürün ${slot + 1}` : `Product ${slot + 1}`)}</span>
                {item && (
                  <IconButton
                    icon="close"
                    label={tr ? `${item.title} ürününü çıkar` : `Remove ${item.title}`}
                    onClick={() => {
                      invalidateVerdict();
                      void removeCompareItem(props.items, item.id).then(props.setItems);
                    }}
                    className="compare-slot-remove"
                  />
                )}
              </div>
            );
          })}
        </div>

        <section className="card stack">
          <span className="label">{tr ? 'Bu sayfadan' : 'From this page'}</span>
          {page?.product ? (
            <>
              <span style={{ fontSize: 14.5, fontWeight: 600 }}>{page.product.title}</span>
              <div>
                <button type="button" className="button ghost small" onClick={addPage}>
                  <Icon name="plus" size={14} />
                  {tr ? 'Ekle' : 'Add'}
                </button>
              </div>
            </>
          ) : (
            <span className="hint">{tr ? 'Açık sayfa bir ürün sayfası değil.' : 'The open page is not a product page.'}</span>
          )}
        </section>

        <section className="card stack">
          <span className="label">{tr ? 'Yazarak ekle' : 'Add by name'}</span>
          <input
            className="input"
            value={query}
            placeholder={tr ? 'Ürün ya da model…' : 'Product or model…'}
            aria-label={tr ? 'Karşılaştırmaya ürün ekle' : 'Add a product to compare'}
            onChange={(event) => { setQuery(event.target.value); setPick(-1); setSuggestionsDismissed(false); }}
            onKeyDown={handleQueryKeyDown}
          />
          {suggestions.length > 0 && (
            <Suggestions
              items={suggestions}
              active={pick}
              language={props.settings.language}
              onPick={(item) => addTyped(item.text)}
              onHover={setPick}
            />
          )}
        </section>

        {threads.length > 0 && (
          <section className="card stack">
            <span className="label">{tr ? 'Geçmişten' : 'From history'}</span>
            {threads.map((thread) => (
              <button key={thread.id} type="button" className="list-link" onClick={() => addThread(thread)}>
                <span className="lead" aria-hidden="true"><Icon name="history" size={18} /></span>
                <span className="grow stack" style={{ gap: 3 }}>
                  <span className="title">{thread.title || (tr ? 'Sohbet' : 'Chat')}</span>
                  <span className="sub">{(thread.messages.find((message) => message.role === 'user')?.text ?? '').slice(0, 90)}</span>
                </span>
                <Icon name="plus" size={16} />
              </button>
            ))}
          </section>
        )}
        {added && <p className="hint" role="status">{added}</p>}
      </main>
    );
  }

  const leadingNorm = leadingTitle ? normTitle(leadingTitle) : '';

  return (
    <main className="screen compare-screen">
      <div className="split-head">
        <h1 className="screen-title">{tr ? 'Karşılaştır' : 'Compare'}</h1>
        <span className="faint">{props.items.length}/3</span>
      </div>

      <div className="compare-focus-row">
        <input
          className="input"
          value={focusNote}
          onChange={(event) => setFocusNote(event.target.value)}
          placeholder={tr ? 'Neye göre kıyaslayalım? (ör. pil ömrü, gürültü)' : 'Focus requirement? (e.g. under $300, battery life)'}
          aria-label={tr ? 'Karşılaştırma odağı' : 'Comparison focus'}
        />
        {analyzing ? (
          <button type="button" className="button ghost small" onClick={() => abortRef.current?.abort()}>
            {tr ? 'Durdur' : 'Stop'}
          </button>
        ) : (
          <button type="button" className="button small" onClick={() => void runLiveCompare()}>
            {rows.length ? (tr ? 'Yeniden araştır' : 'Re-run') : (tr ? 'Araştır' : 'Research')}
          </button>
        )}
      </div>

      {analyzing && (
        <AgentActivity steps={analyzeSteps} running answering={false} since={analyzeStart} tr={tr} />
      )}
      {analyzeError && <p className="error">{analyzeError}</p>}

      <div className="compare-grid-panel" style={{ '--cols': props.items.length } as CSSProperties}>
        {props.items.map((item, index) => {
          const best = Boolean(leadingNorm && normTitle(item.title) === leadingNorm);
          const rawItemUrl = item.url ? cleanOutboundUrl(item.url) : '';
          const safeItemUrl = /^https?:\/\//i.test(rawItemUrl) ? rawItemUrl : '';
          return (
            <article className={`compare-col${best ? ' is-win' : ''}`} key={item.id} style={{ '--i': index } as CSSProperties}>
              <header className="compare-col-head">
                <span className="page-card-fav" aria-hidden="true">{(item.host || item.title || '?')[0].toUpperCase()}</span>
                <div className="grow">
                  <h2>{safeItemUrl ? <ShopLink url={item.url}>{item.title}</ShopLink> : item.title}</h2>
                  <span className="sub">{[money(item), item.host].filter(Boolean).join(' · ') || (tr ? 'Fiyat yok' : 'No price')}</span>
                </div>
                <div className="compare-col-tools">
                  <IconButton
                    icon="left"
                    label={tr ? 'Sola taşı' : 'Move left'}
                    disabled={index === 0}
                    onClick={() => void moveCompareItem(props.items, item.id, -1).then(props.setItems)}
                    className="tiny"
                  />
                  <IconButton
                    icon="close"
                    label={tr ? 'Çıkar' : 'Remove'}
                    onClick={() => {
                      invalidateVerdict();
                      void removeCompareItem(props.items, item.id).then(props.setItems);
                    }}
                    className="tiny"
                  />
                </div>
              </header>
              {best && <span className="compare-win">{tr ? 'Öne çıkan' : 'Leading'}</span>}

              {rows.map((label) => {
                const row = (item.criteria ?? []).find((candidate) => candidate.label.toLowerCase() === label.toLowerCase());
                const status = statusOf(row?.value ?? '');
                const rawSrc = row?.sourceUrl ? cleanOutboundUrl(row.sourceUrl) : safeItemUrl;
                const safeSrc = /^https?:\/\//i.test(rawSrc) ? rawSrc : '';
                return (
                  <div className={`compare-cell${row?.winner ? ' is-best' : ''}`} key={label}>
                    <span className="compare-label">{label}</span>
                    <span className="compare-value">
                      <Icon name={row?.winner || status === 'ok' ? 'check' : status === 'unknown' ? 'warning' : 'info'} size={12} className={`status ${row?.winner ? 'ok' : status}`} />
                      <span>{row?.value || '—'}</span>
                    </span>
                    {typeof row?.score === 'number' && (
                      <div className="vc-bar-track" aria-hidden="true">
                        <div className={`vc-bar-fill${row.winner ? ' is-win' : ''}`} style={{ width: `${Math.max(8, row.score)}%` }} />
                      </div>
                    )}
                    {row?.sourceHost && (safeSrc ? (
                      <a className="compare-src" href={safeSrc} target="_blank" rel="noopener noreferrer">
                        {row.sourceHost}
                      </a>
                    ) : (
                      <span className="compare-src">{row.sourceHost}</span>
                    ))}
                  </div>
                );
              })}

              {rows.length === 0 && priorities.map((label) => (
                <div className="compare-cell stub" key={`p-${label}`}>
                  <span className="compare-label">{label}</span>
                  <span className="compare-value">—</span>
                </div>
              ))}
            </article>
          );
        })}
      </div>

      <AffiliateNote urls={props.items.flatMap((item) => (item.url ? [item.url] : []))} tr={tr} />

      <div className="compare-verdict">
        <Icon name="check" size={16} />
        <div className="grow stack" style={{ gap: 2 }}>
          <span>{verdict?.summary || (leadingTitle ? (tr ? `Öne çıkan: ${leadingTitle}` : `Leading: ${leadingTitle}`) : (tr ? 'Karşılaştırma hazır.' : 'Ready to compare.'))}</span>
        </div>
        {props.onAskCompare && (
          <button type="button" className="button ghost small" onClick={askFollowUp}>
            {tr ? 'Sohbette sor' : 'Discuss'}
          </button>
        )}
      </div>

      <div className="compare-add">
        <input
          className="input"
          value={query}
          placeholder={tr ? 'Üçüncü ürünü ekle…' : 'Add a third product…'}
          aria-label={tr ? 'Karşılaştırmaya ürün ekle' : 'Add a product to compare'}
          disabled={props.items.length >= 3}
          onChange={(event) => { setQuery(event.target.value); setPick(-1); setSuggestionsDismissed(false); }}
          onKeyDown={handleQueryKeyDown}
        />
        <button type="button" className="button small" onClick={() => addTyped(query)} disabled={!query.trim() || props.items.length >= 3}>
          <Icon name="plus" size={14} />
          {tr ? 'Ekle' : 'Add'}
        </button>
        <button type="button" className="button ghost small" onClick={props.onOpenPopup}>
          <Icon name="share" size={14} />
          {tr ? 'Ayrı pencerede aç' : 'Open in a window'}
        </button>
      </div>
      {suggestions.length > 0 && props.items.length < 3 && (
        <Suggestions
          items={suggestions}
          active={pick}
          language={props.settings.language}
          onPick={(item) => addTyped(item.text)}
          onHover={setPick}
        />
      )}
      {added && <p className="hint" role="status">{added}</p>}
    </main>
  );
}
