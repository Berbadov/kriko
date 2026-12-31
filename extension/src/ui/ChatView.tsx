import { useEffect, useMemo, useRef, useState } from 'react';
import type { Message, Reading, Source, Step } from '@engine/types';
import type { Suggestion } from '@engine/suggest';
import { visualsToPlainText } from '@engine/visuals';
import { COMPOSER_MODES, modeHint, modeLabel, type ComposerMode } from './modes';

import { readPageScreenshot, runKrikoTurn } from '../engine-bridge/turn';
import { createSession, quotaLabel, refreshAccount, type StoredSession } from '../engine-bridge/session';
import { sendMessage, type PageReadResult } from '../lib/messaging';
import { isLocalProvider, OWN_PROVIDER_LABEL, type Settings } from '../providers/types';
import { newThread, saveThread, threadTitle, type ThreadRecord } from '../storage/threads';
import { AffiliateNote, ShopLink } from './ShopLink';
import { AgentActivity } from './AgentActivity';
import { Answer } from './Answer';
import { Suggestions } from './SuggestionList';
import { suggestionsFor } from './suggestions';
import { UpgradeCard } from './UpgradeCard';
import { answerHeading, showAnswerActions } from './answerMeta';
import { checksLeftHint, isQuotaErrorCode, upgradeState } from './upgrade';
import { greetingFor } from '../../../src/components/greeting';
import { answerLanguage } from '../i18n/answer';
import { extractFollowups } from '@engine/followups';
import { addCompareItem, makeItem } from '../compare/store';
import { addWatch, loadWatches } from '../prices/store';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { PageCard } from './PageCard';
import { preferredPageRead } from './pageRead';
import { useCompareItems } from './useCompare';
import type { PendingHandoff } from './App';
import { productForKey } from './remembered';
import { readRemembered, rememberProduct } from '../storage/remembered';
import { productKey } from '../page/kbutton';
import { shareUrl } from '../growth/review';
import { ReviewPrompt } from './ReviewPrompt';
import { Bag } from './Bag';

function id(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function MessageAffiliateNote(props: { message: Message; tr: boolean }) {
  const urls = useMemo(() => {
    const found = new Set<string>((props.message.sources ?? []).map((source) => source.url));
    for (const match of props.message.text.matchAll(/\]\((https?:\/\/[^\s)]+)\)/g)) found.add(match[1]);
    return [...found];
  }, [props.message]);
  return <AffiliateNote urls={urls} tr={props.tr} />;
}

export function ChatView(props: {
  settings: Settings;
  session: StoredSession | null;
  onSession: (session: StoredSession) => void;
  onSettings: (patch: Partial<Settings>) => Promise<Settings>;
  pending: PendingHandoff | null;
  onConsumePending: () => void;
  opened: ThreadRecord | null;
  onOpened: () => void;
  onOpenView: (view: 'settings' | 'history' | 'compare' | 'ai') => void;
  onTitle: (title: string) => void;
}) {
  const tr = props.settings.language === 'tr';
  const isAnswerTr = (text: string) => answerLanguage(text, props.settings.language) === 'tr';
  const [thread, setThread] = useState<ThreadRecord | null>(null);
  const threadRef = useRef<ThreadRecord | null>(null);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<ComposerMode>('auto');
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [liveSteps, setLiveSteps] = useState<Step[]>([]);
  const [turnStartedAt, setTurnStartedAt] = useState<number>(0);
  const [error, setError] = useState('');
  const [page, setPage] = useState<PageReadResult | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [shotWanted, setShotWanted] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const openedRef = useRef<ThreadRecord | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const screenRef = useRef<HTMLElement | null>(null);
  const modeWrapRef = useRef<HTMLDivElement | null>(null);
  const moreWrapRef = useRef<HTMLDivElement | null>(null);
  const pinnedProductRef = useRef(false);
  const [suggestionIndex, setSuggestionIndex] = useState(-1);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const [sourceSheet, setSourceSheet] = useState<{ items: Source[]; tr: boolean } | null>(null);
  const [compareItems, setCompareItems] = useCompareItems();
  const [trackedUrls, setTrackedUrls] = useState<Set<string>>(new Set());
  const [moreOpen, setMoreOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const [pageNotice, setPageNotice] = useState('');
  const [rememberedKeys, setRememberedKeys] = useState<Set<string>>(new Set());

  useEffect(() => () => { abort.current?.abort(); }, []);

  useEffect(() => {
    if (!sourceSheet && !modeMenuOpen && !moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (sourceSheet) setSourceSheet(null);
      else if (modeMenuOpen) setModeMenuOpen(false);
      else if (moreOpen) setMoreOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (modeMenuOpen && !modeWrapRef.current?.contains(target)) setModeMenuOpen(false);
      if (moreOpen && !moreWrapRef.current?.contains(target)) setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [sourceSheet, modeMenuOpen, moreOpen]);

  const commit = (next: ThreadRecord | null) => {
    threadRef.current = next;
    setThread(next);
  };

  useEffect(() => {
    let alive = true;
    const load = () => {
      void sendMessage<PageReadResult>({ type: 'page:read' })
        .then((result) => { if (alive) setPage((current) => preferredPageRead(current, result, pinnedProductRef.current)); })
        .catch(() => undefined);
    };
    const loadTracked = () => {
      void loadWatches()
        .then((rows) => { if (alive) setTrackedUrls(new Set(rows.map((row) => row.url).filter(Boolean))); })
        .catch(() => undefined);
    };
    load();
    loadTracked();
    const loadRemembered = () => void readRemembered().then((rows) => { if (alive) setRememberedKeys(new Set(rows.map((row) => row.key))); }).catch(() => undefined);
    loadRemembered();
    const onVisible = () => { if (document.visibilityState === 'visible') { load(); loadRemembered(); loadTracked(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!props.opened || props.opened === openedRef.current) return;
    openedRef.current = props.opened;
    commit(props.opened);
    setReading(null);
    props.onTitle(props.opened.messages.length ? props.opened.title : '');
    props.onOpened();
  }, [props.opened]);

  useEffect(() => {
    if (!props.pending) return;
    setInput(props.pending.question);
    setSuggestionsDismissed(false);
    if (props.pending.product) {
      pinnedProductRef.current = true;
      setPage({ product: productForKey(props.pending.product), url: props.pending.product.url, title: props.pending.product.title });
    } else {
      pinnedProductRef.current = false;
    }
    props.onConsumePending();
    inputRef.current?.focus();
  }, [props.pending]);

  useEffect(() => {
    const area = inputRef.current;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${Math.min(132, area.scrollHeight)}px`;
  }, [input]);

  const messageCount = thread?.messages.length ?? 0;
  const lastMessageTextLen = thread?.messages.at(-1)?.text?.length ?? 0;
  useEffect(() => {
    const el = screenRef.current;
    if (!el || !messageCount) return;
    el.scrollTop = el.scrollHeight;
  }, [messageCount, lastMessageTextLen, liveSteps.length]);

  const lastAssistant = thread?.messages.filter((message) => message.role === 'assistant').at(-1) ?? null;
  const sources = lastAssistant?.sources ?? [];
  const canCompare = sources.length >= 2;
  const lastFailed = lastAssistant && !lastAssistant.pending && lastAssistant.error ? lastAssistant : null;
  const sessionQuota = props.session?.quota ?? null;
  const upgrade = upgradeState({
    errorCode: lastFailed?.errorCode,
    plan: props.session?.plan,
    quota: sessionQuota,
  });
  const upgradeFromTurn = Boolean(lastFailed && isQuotaErrorCode(lastFailed.errorCode));
  const quotaFresh = !props.session || Date.now() - props.session.at < 10 * 60_000;
  const showUpgrade = props.settings.route === 'kriko' && !running && upgrade.kind !== 'none' && (upgradeFromTurn || quotaFresh);
  const composerLeft = props.settings.route === 'kriko' ? checksLeftHint(props.session?.plan, sessionQuota) : null;
  const suggestions = useMemo(
    () => (input.trim() && !running && !suggestionsDismissed ? suggestionsFor(input, props.settings.language, thread?.messages ?? []) : []),
    [input, running, suggestionsDismissed, thread?.messages, props.settings.language],
  );

  useEffect(() => setSuggestionIndex(-1), [input]);

  const pickSuggestion = (suggestion: Suggestion) => {
    setInput(suggestion.text);
    setSuggestionsDismissed(false);
    if (suggestion.mode) setMode(suggestion.mode);
    setSuggestionIndex(-1);
    inputRef.current?.focus();
  };

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || running) return;
    setError('');
    setLiveSteps([]);
    const current = threadRef.current ?? newThread(threadTitle(question));
    const history = current.messages;
    const user: Message = {
      id: id(),
      role: 'user',
      text: question,
      createdAt: Date.now(),
      ...(reading ? { reading } : {}),
    };
    const assistantId = id();
    const assistant: Message = {
      id: assistantId,
      role: 'assistant',
      text: '',
      createdAt: Date.now() + 1,
      pending: true,
      sources: [],
    };
    let next: ThreadRecord = {
      ...current,
      title: current.messages.length ? current.title : threadTitle(question),
      messages: [...current.messages, user, assistant],
      updatedAt: Date.now(),
    };
    commit(next);
    setInput('');
    setRunning(true);
    setTurnStartedAt(Date.now());
    props.onTitle(page?.product?.title || threadTitle(question));
    const controller = new AbortController();
    abort.current = controller;
    const patch = (change: (message: Message) => Message) => {
      if (!threadRef.current) return;
      next = {
        ...threadRef.current,
        messages: threadRef.current.messages.map((message) => (message.id === assistantId ? change(message) : message)),
      };
      commit(next);
    };
    const started = Date.now();
    let firstTokenMs: number | null = null;
    let streamed = '';
    try {
      let session = props.session;
      if (props.settings.route === 'kriko' && !session) {
        session = await createSession(props.settings);
        props.onSession(session);
      }
      const execute = (activeSession: StoredSession | null) => runKrikoTurn({
        question,
        history,
        mode,
        settings: props.settings,
        session: activeSession,
        language: props.settings.language,
        signal: controller.signal,
        reading,
        onText: (delta) => {
          if (firstTokenMs === null) firstTokenMs = Date.now() - started;
          streamed += delta;
          patch((message) => ({ ...message, text: streamed }));
        },
        onDiscardText: () => {
          streamed = '';
          patch((message) => ({ ...message, text: '' }));
        },
        onSources: (nextSources) => patch((message) => ({ ...message, sources: nextSources as Source[] })),
        onStep: (step) => setLiveSteps((steps) => [...steps, step]),
      });
      let result = await execute(session);
      if (props.settings.route === 'kriko' && result.errorCode === 'session_invalid' && !controller.signal.aborted) {
        session = await createSession(props.settings, true);
        props.onSession(session);
        streamed = '';
        patch((message) => ({ ...message, text: '', sources: [] }));
        result = await execute(session);
      }
      next = {
        ...next,
        messages: next.messages.map((message) => message.id === assistantId
          ? {
            ...message,
            text: result.text || message.text,
            sources: result.sources,
            steps: result.steps,
            pending: false,
            error: result.error || undefined,
            errorCode: result.errorCode,
            stopped: result.stopped,
            unverified: result.unverified,
            unconfirmedClaims: result.unconfirmedClaims,
          }
          : message),
        updatedAt: Date.now(),
      };
      commit(next);
      void saveThread(next);
      setReading(null);
      if (result.error) setError(result.error);
      if (props.settings.route === 'kriko' && session) void refreshAccount(props.settings).then((fresh) => fresh && props.onSession(fresh));
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : (tr ? 'Yanıt çalıştırılamadı.' : 'The turn could not run.');
      setError(message);
      patch((item) => ({ ...item, pending: false, error: message }));
      if (threadRef.current) void saveThread(threadRef.current);
    } finally {
      setRunning(false);
      abort.current = null;
    }
  };

  const stop = () => {
    abort.current?.abort();
    setRunning(false);
  };

  const readThisPage = async () => {
    setError('');
    setPageNotice('');
    pinnedProductRef.current = false;
    const includeShot = shotWanted && props.settings.route === 'kriko';
    const result = await sendMessage<PageReadResult>({ type: 'page:read', includeShot });
    setPage(result);
    if (result.error) {
      setError(result.error);
      return;
    }
    if (includeShot && result.shot && props.settings.route === 'kriko') {
      try {
        let activeSession = props.session;
        if (!activeSession) {
          activeSession = await createSession(props.settings);
          props.onSession(activeSession);
        }
        const read = await readPageScreenshot(props.settings, activeSession, result.shot);
        setReading(read.reading);
        const identified = [read.reading.brand, read.reading.product, read.reading.model].filter(Boolean).join(' ').trim();
        if (identified && !input.trim()) {
          setInput(tr
            ? `${identified} alınır mı? Bilinen sorunları neler?`
            : `Should I buy the ${identified}? What is known to go wrong?`);
        }
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : (tr ? 'Ekran görüntüsü okunamadı.' : 'The screenshot could not be read.'));
      }
    }
    if (result.product) {
      if (thread && thread.messages.length > 0) {
        setInput(tr
          ? `${result.product.title} alınır mı? Bilinen sorunları neler?`
          : `Should I buy the ${result.product.title}? What is known to go wrong?`);
        inputRef.current?.focus();
      }
      return;
    }
    const cleanTitle = result.title.trim();
    if (cleanTitle) {
      setPageNotice(tr
        ? `Sayfa okundu (ürün şeması yok): ${cleanTitle.slice(0, 80)}`
        : `Page read (no product metadata): ${cleanTitle.slice(0, 80)}`);
      if (!input.trim()) {
        setInput(tr
          ? `${cleanTitle.slice(0, 100)} — bilinen sorunları neler?`
          : `${cleanTitle.slice(0, 100)} — what is known to go wrong?`);
        inputRef.current?.focus();
      }
    } else {
      setPageNotice(tr ? 'Bu sayfada ürün bilgisi bulunamadı.' : 'No product details were found on this page.');
    }
  };

  const askPage = () => {
    const product = page?.product;
    if (!product) return;
    const question = tr
      ? `${product.title} alınır mı? Bilinen sorunları ve nelere dikkat etmem gerektiğini söyle.`
      : `Should I buy the ${product.title}? Tell me what is known to go wrong and what to check first.`;
    void send(question);
  };

  const addPageToCompare = async () => {
    const product = page?.product;
    if (!product) return;
    setCompareItems(await addCompareItem(compareItems, makeItem({
      title: product.title,
      price: product.price,
      currency: product.currency,
      host: product.host,
      url: product.url,
    })));
    props.onOpenView('compare');
  };

  const trackPage = async () => {
    const product = page?.product;
    if (!product) return;
    setError('');
    try {
      const watches = await addWatch({
        url: product.url,
        name: product.title,
        currency: product.currency || props.settings.currency,
        intervalHours: 24,
      });
      setTrackedUrls(new Set(watches.map((watch) => watch.url).filter(Boolean)));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : (tr ? 'Ürün takibe eklenemedi.' : 'Could not track this product.'));
    }
  };

  const compareAnswer = async () => {
    const products = sources.filter((source) => source.productName || source.productPrice);
    let next = compareItems;
    if (products.length > 0) {
      for (const source of products.slice(0, 3)) {
        next = await addCompareItem(next, makeItem({
          title: source.productName || source.title,
          price: source.productPrice ?? '',
          host: source.host,
          url: source.url,
        }));
      }
    } else if (page?.product) {
      next = await addCompareItem(next, makeItem({
        title: page.product.title,
        price: page.product.price,
        currency: page.product.currency,
        host: page.product.host,
        url: page.product.url,
      }));
    } else if (thread?.title) {
      const top = sources[0];
      next = await addCompareItem(next, makeItem({
        title: thread.title,
        host: top?.host ?? '',
        url: top?.url ?? '',
      }));
    }
    setCompareItems(next);
    props.onOpenView('compare');
  };

  const flash = (text: string) => {
    setCopied(text);
    window.setTimeout(() => setCopied(''), 1600);
  };

  const copyAnswer = async () => {
    const raw = lastAssistant?.text ?? '';
    const text = visualsToPlainText(extractFollowups(raw).text).trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      flash(tr ? 'Kopyalandı' : 'Copied');
    } catch {
      flash(tr ? 'Kopyalanamadı' : 'Could not copy');
    }
  };

  const shareAnswer = async () => {
    const raw = lastAssistant?.text ?? '';
    const text = visualsToPlainText(extractFollowups(raw).text).trim();
    if (!text) return;
    const target = window.parent !== window ? undefined : `${window.location.href}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: thread?.title ?? 'Kriko', text, ...(target ? { url: target } : {}) });
        return;
      } catch {
        // The share sheet was dismissed; the clipboard is the fallback.
      }
    }
    await copyAnswer();
  };

  const shareKriko = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl(import.meta.env.BROWSER));
      flash(tr ? 'Bağlantı kopyalandı' : 'Link copied');
    } catch {
      flash(tr ? 'Kopyalanamadı' : 'Could not copy');
    }
  };

  const regenerate = () => {
    const question = [...(thread?.messages ?? [])].reverse().find((message) => message.role === 'user')?.text;
    if (question) void send(question);
  };

  const reportHref = () => {
    const body = [
      tr ? 'Bu yanıtla ilgili sorun:' : 'Something wrong with this answer:',
      lastAssistant?.text.slice(0, 900) ?? '',
      '',
      lastAssistant?.sources?.map((source) => `${source.n}. ${source.title} — ${source.url}`).join('\n') ?? '',
    ].join('\n');
    return `mailto:krikocc@proton.me?subject=${encodeURIComponent(tr ? 'Kriko yanıt bildirimi' : 'Kriko answer report')}&body=${encodeURIComponent(body)}`;
  };

  const upgradeCard = showUpgrade && (
    <UpgradeCard
      state={upgrade}
      error={upgradeFromTurn ? lastFailed?.error ?? '' : ''}
      session={props.session}
      settings={props.settings}
      onSession={props.onSession}
      onOpenSettings={() => props.onOpenView('ai')}
      onRetry={regenerate}
    />
  );

  return (
    <div className="chat-app">
      <main className="screen" ref={screenRef}>
        {!thread || !thread.messages.length ? (
          <div className="stack landing">
            {page?.product && (
              <PageCard
                product={page.product}
                tr={tr}
                tracking={Boolean(page.product.url && trackedUrls.has(page.product.url))}
                compared={compareItems.some((item) => item.url && item.url === page.product?.url)}
                onCheck={askPage}
                onTrack={() => void trackPage()}
                onCompare={() => void addPageToCompare()}
              />
            )}
            <div className="landing-hero">
              {!page?.product && <Bag mood="idle" size={48} />}
              <h1 className="screen-title landing-title">{greetingFor(new Date(), props.settings.language)}</h1>
              <p className="screen-sub">
                {tr
                  ? 'Tam ürünü yaz veya açık sayfayı okut. Kriko bilinen sorunları kaynaklarıyla getirir.'
                  : 'Name the exact product, or read the page you have open. Kriko brings what is known to go wrong, with sources.'}
              </p>
            </div>
            <div className="icon-row" role="group" aria-label={tr ? 'Hızlı işlemler' : 'Quick actions'}>
              <IconButton icon="scan" label={tr ? 'Bu sayfayı oku' : 'Read this page'} onClick={() => void readThisPage()} touch />
              <IconButton
                icon="camera"
                label={tr ? 'Ekran görüntüsünü de gönder' : 'Also send a screenshot'}
                pressed={shotWanted}
                onClick={() => setShotWanted((value) => !value)}
                touch
              />
              <IconButton icon="history" label={tr ? 'Geçmiş' : 'History'} onClick={() => props.onOpenView('history')} touch />
            </div>
            {reading && (
              <div className="card">
                <span className="label">{tr ? 'Ekrandan okunan' : 'Read from the screenshot'}</span>
                <p>{[reading.brand, reading.product, reading.model].filter(Boolean).join(' · ')}</p>
                {reading.price && <p className="faint">{reading.price}</p>}
              </div>
            )}
            {pageNotice && <p className="hint" role="status">{pageNotice}</p>}
            {error && <p className="error">{error}</p>}
            {upgradeCard}
            {!thread && (
              <p className="landing-hint">
                {tr ? 'Bir ürün adı, model numarası veya ürün sayfası bağlantısı yeterli.' : 'A product name, model number or product page link is enough.'}
              </p>
            )}
          </div>
        ) : (
          <div className="stack" style={{ gap: 18 }}>
            {thread.messages.map((message) => (
              <div className="turn" key={message.id}>
                {message.role === 'user' ? (
                  <div className="bubble">{message.text}</div>
                ) : (
                  <div className="answer">
                    {(message.pending || (message.steps?.length ?? 0) > 0) && (
                      <AgentActivity
                        steps={message.pending ? liveSteps : (message.steps ?? [])}
                        running={Boolean(message.pending)}
                        answering={Boolean(message.pending && message.text)}
                        since={message.pending ? (turnStartedAt || message.createdAt) : message.createdAt}
                        tr={tr}
                      />
                    )}
                    {message.text && (
                      <div className="answer-head">
                        <h2 className="answer-title">
                          {answerHeading(message.sources, isAnswerTr(message.text))}
                        </h2>
                        {(message.sources?.length ?? 0) > 0 && (
                          <button type="button" className="answer-sub source-open" onClick={() => setSourceSheet({ items: message.sources ?? [], tr: isAnswerTr(message.text) })}>
                            {message.sources!.length} {isAnswerTr(message.text) ? 'kaynak' : message.sources!.length === 1 ? 'source' : 'sources'}
                          </button>
                        )}
                      </div>
                    )}
                    {message.text && (
                      <Answer
                        text={extractFollowups(message.text).text}
                        sources={message.sources ?? []}
                        tr={isAnswerTr(message.text)}
                        onCite={() => setSourceSheet({ items: message.sources ?? [], tr: isAnswerTr(message.text) })}
                      />
                    )}
                    {message.text && extractFollowups(message.text).options.length > 0 && (
                      <div className="followups" aria-label={isAnswerTr(message.text) ? 'Devam soruları' : 'Follow-ups'}>
                        {extractFollowups(message.text).options.map((option) => (
                          <button key={option} type="button" className="followup" onClick={() => void send(option)}>
                            {option}
                          </button>
                        ))}
                      </div>
                    )}
                    {message.stopped && <p className="faint">{tr ? 'Durduruldu.' : 'Stopped.'}</p>}
                    {message.error && !(showUpgrade && upgradeFromTurn && message.id === lastFailed?.id) && <p className="error">{message.error}</p>}
                    {(message.sources?.length ?? 0) > 0 && (
                      <section className="sources" aria-label={isAnswerTr(message.text) ? 'Kaynaklar' : 'Sources'}>
                        {message.sources!.map((source) => (
                          <button
                            type="button"
                            className="source fav"
                            key={source.n}
                            aria-label={`${source.n}. ${source.title || source.host}`}
                            onClick={() => setSourceSheet({ items: message.sources ?? [], tr: isAnswerTr(message.text) })}
                          >
                            <span className="source-letter" aria-hidden="true">{(source.host || '?')[0].toUpperCase()}</span>
                            <span className="source-host">{source.host}</span>
                          </button>
                        ))}
                      </section>
                    )}
                    {message.sources?.some((source) => source.productName || source.productPrice) && (
                      <div className="stack">
                        {message.sources.filter((source) => source.productName || source.productPrice).slice(0, 3).map((source) => {
                          const rememberedKey = productKey(source.productName || source.title, source.url);
                          return (
                            <div className="product-card" key={`p-${source.n}`}>
                              {source.productImageUrl && <img src={source.productImageUrl} alt="" referrerPolicy="no-referrer" />}
                              <div className="grow stack">
                                <div className="name">{source.productName || source.title}</div>
                                <div className="meta">{[source.productPrice, source.host].filter(Boolean).join(' · ')}</div>
                                <ShopLink className="faint" url={source.url}>{tr ? 'ürüne git' : 'open product'}</ShopLink>
                              </div>
                              <IconButton
                                icon="check"
                                label={tr ? 'K ile hatırla' : 'Remember with K'}
                                pressed={rememberedKeys.has(rememberedKey)}
                                onClick={() => void rememberProduct({
                                  key: rememberedKey,
                                  title: source.productName || source.title,
                                  url: source.url,
                                  host: source.host,
                                  price: source.productPrice ?? '',
                                  currency: '',
                                  brand: '',
                                }).then((rows) => setRememberedKeys(new Set(rows.map((row) => row.key)))).catch(() => setPageNotice(tr ? 'Ürün hatırlanamadı.' : 'The product could not be remembered.'))}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {(message.text || message.sources?.length) ? <MessageAffiliateNote message={message} tr={isAnswerTr(message.text)} /> : null}
                    {showAnswerActions(message) && message.id === lastAssistant?.id && (
                      <div className="answer-actions">
                        <IconButton icon="compare" label={tr ? 'Karşılaştır' : 'Compare'} onClick={() => void compareAnswer()} disabled={!canCompare} />
                        <IconButton icon="copy" label={tr ? 'Kopyala' : 'Copy'} onClick={() => void copyAnswer()} />
                        <IconButton icon="share" label={tr ? 'Paylaş' : 'Share'} onClick={() => void shareAnswer()} />
                        <a className="icon-button tip" data-tip={tr ? 'Bildir' : 'Report'} aria-label={tr ? 'Bildir' : 'Report'} href={reportHref()}>
                          <Icon name="flag" size={18} />
                        </a>
                        <IconButton icon="refresh" label={tr ? 'Yeniden yanıtla' : 'Regenerate'} onClick={regenerate} />
                        <div className="more-wrap" ref={moreWrapRef}>
                          <button
                            type="button"
                            className="icon-button tip"
                            data-tip={tr ? 'Daha fazla' : 'More'}
                            aria-label={tr ? 'Daha fazla' : 'More'}
                            aria-haspopup="menu"
                            aria-expanded={moreOpen}
                            onClick={() => setMoreOpen((open) => !open)}
                          >
                            <Icon name="more" size={18} />
                          </button>
                          {moreOpen && (
                            <div className="more-menu" role="menu">
                              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); props.onOpenView('history'); }}>
                                <Icon name="history" size={15} /> {tr ? 'Geçmiş' : 'History'}
                              </button>
                              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); props.onOpenView('settings'); }}>
                                <Icon name="more" size={15} /> {tr ? 'Ayarlar' : 'Settings'}
                              </button>
                              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); void shareKriko(); }}>
                                <Icon name="share" size={15} /> {tr ? 'Kriko’yu paylaş' : 'Share Kriko'}
                              </button>
                            </div>
                          )}
                        </div>
                        {copied && <span className="faint" role="status">{copied}</span>}
                      </div>
                    )}
                    {message.id === lastAssistant?.id && !message.pending && <ReviewPrompt tr={tr} messageId={message.id} ok={!message.error && !message.stopped} />}
                  </div>
                )}
              </div>
            ))}
            {upgradeCard}
            {pageNotice && <p className="hint" role="status">{pageNotice}</p>}
            {error && !(showUpgrade && upgradeFromTurn) && <p className="error">{error}</p>}
          </div>
        )}
      </main>

      <div className="composer">
        <div id="kriko-suggestions">
          <Suggestions
            items={suggestions}
            active={suggestionIndex}
            language={props.settings.language}
            onPick={pickSuggestion}
            onHover={setSuggestionIndex}
          />
        </div>
        <div className="composer-box">
          <div className="composer-row">
            <IconButton icon="scan" label={tr ? 'Bu sayfayı oku' : 'Read this page'} onClick={() => void readThisPage()} className="mini" touch />
            <textarea
              ref={inputRef}
              value={input}
              placeholder={tr ? 'Ürün, model ya da soru…' : 'Product, model or question…'}
              aria-label={tr ? 'Sorun' : 'Your question'}
              aria-autocomplete="list"
              aria-controls="kriko-suggestions"
              aria-expanded={suggestions.length > 0}
              onChange={(event) => { setInput(event.target.value); setSuggestionsDismissed(false); }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && suggestions.length) {
                  event.preventDefault();
                  setSuggestionIndex((index) => (index + 1) % suggestions.length);
                  return;
                }
                if (event.key === 'ArrowUp' && suggestions.length) {
                  event.preventDefault();
                  setSuggestionIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
                  return;
                }
                if (event.key === 'Escape' && suggestions.length) {
                  event.preventDefault();
                  event.stopPropagation();
                  setSuggestionsDismissed(true);
                  setSuggestionIndex(-1);
                  return;
                }
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  if (suggestionIndex >= 0 && suggestions[suggestionIndex]) {
                    pickSuggestion(suggestions[suggestionIndex]);
                    return;
                  }
                  void send(input);
                }
              }}
              rows={1}
            />
            {running ? (
              <button type="button" className="send is-stop" onClick={stop} aria-label={tr ? 'Durdur' : 'Stop'}>■</button>
            ) : (
              <button type="button" className="send" onClick={() => void send(input)} disabled={!input.trim()} aria-label={tr ? 'Gönder' : 'Send'}>↑</button>
            )}
          </div>
          <div className="composer-tools">
            <div className="mode-wrap" ref={modeWrapRef}>
              <button
                type="button"
                className="mode-trigger"
                aria-haspopup="listbox"
                aria-expanded={modeMenuOpen}
                onClick={() => setModeMenuOpen((open) => !open)}
              >
                <span>{modeLabel(mode, props.settings.language)}</span>
                <svg className="chev" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {modeMenuOpen && (
                <div className="mode-menu" role="listbox" aria-label={tr ? 'Mod' : 'Mode'}>
                  {COMPOSER_MODES.map((item) => (
                    <button
                      key={item}
                      type="button"
                      role="option"
                      aria-selected={mode === item}
                      className="mode-option"
                      onClick={() => { setMode(item); setModeMenuOpen(false); }}
                    >
                      <span className="mode-option-label">{modeLabel(item, props.settings.language)}</span>
                      <span className="mode-option-hint">{modeHint(item, props.settings.language)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className={composerLeft ? 'quota is-low' : 'quota'}>
              {props.settings.route === 'kriko'
                ? (composerLeft
                    ? (tr
                        ? composerLeft.period === 'month' ? `bu ay ${composerLeft.count} kontrol kaldı` : `bugün ${composerLeft.count} kontrol kaldı`
                        : composerLeft.period === 'month' ? `${composerLeft.count} checks left this month` : `${composerLeft.count} checks left today`)
                    : quotaLabel(props.session?.quota ?? null, props.settings.language))
                : props.settings.route === 'chrome'
                  ? (tr ? 'Chrome yerleşik AI' : 'Chrome built-in AI')
                  : isLocalProvider(props.settings.own.provider)
                    ? `${OWN_PROVIDER_LABEL[props.settings.own.provider]} · ${props.settings.own.model}`
                    : `${tr ? 'Kendi anahtarın' : 'Your own key'} · ${OWN_PROVIDER_LABEL[props.settings.own.provider]}`}
            </span>
          </div>
        </div>
      </div>
      {sourceSheet && (
        <div className="sheet-scrim" role="presentation" onClick={() => setSourceSheet(null)}>
          <section className="sheet" role="dialog" aria-modal="true" aria-label={sourceSheet.tr ? 'Kaynaklar' : 'Sources'} onClick={(event) => event.stopPropagation()}>
            <div className="sheet-head">
              <span>{sourceSheet.tr ? 'Kaynaklar' : 'Sources'}</span>
              <button type="button" className="button ghost small" onClick={() => setSourceSheet(null)}>{sourceSheet.tr ? 'Kapat' : 'Close'}</button>
            </div>
            <div className="sheet-body">
              {sourceSheet.items.map((source) => (
                <ShopLink className="sheet-source" key={source.n} url={source.url}>
                  <span className="source-n">{source.n}</span>
                  <span className="grow stack" style={{ gap: 2 }}>
                    <span className="title">{source.title || source.host}</span>
                    <span className="sub">{source.host}</span>
                  </span>
                  <span aria-hidden="true">↗</span>
                </ShopLink>
              ))}
              <AffiliateNote urls={sourceSheet.items.map((source) => source.url)} tr={sourceSheet.tr} />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
