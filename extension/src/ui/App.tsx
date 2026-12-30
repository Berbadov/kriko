import { useEffect, useMemo, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { setLanguage } from '../../../src/i18n';

import { createSession, loadSession, refreshAccount, type StoredSession } from '../engine-bridge/session';
import type { Settings } from '../providers/types';
import type { KPlanItem } from '../page/kbutton';
import { newThread, type ThreadRecord } from '../storage/threads';
import { pendingDecision } from './pending';
import { loadSettings, saveSettings, subscribeSettings, updateSettings } from '../storage/settings';
import { withDevSeed } from '../dev/seed';
import { FirstRun } from './FirstRun';
import { ChatView } from './ChatView';
import { SettingsView } from './SettingsView';
import { SettingsHome } from './SettingsHome';
import { HistoryView } from './HistoryView';
import { CatalogView } from './CatalogView';
import { PricesView } from './PricesView';
import { VaultView } from './VaultView';
import { PrioritiesView } from './PrioritiesView';
import { SourcesView } from './SourcesView';
import { CompareView } from './CompareView';
import { TabBar } from './TabBar';
import { BrandMark } from './BrandMark';
import { applyTheme, cssVars } from './tokens';
import { useCompareItems } from './useCompare';
import { useTooltips } from './useTooltips';
import { comparePayloadFor } from '../compare/panel';
import { sendMessage } from '../lib/messaging';
import { Icon } from './Icon';

const PENDING_KEY = 'kriko.pending.v1';

/** What a message to the panel carries beyond the question: the product it pressed. */
export interface PendingHandoff {
  question: string;
  product?: KPlanItem;
}

export type View = 'chat' | 'history' | 'catalog' | 'prices' | 'compare' | 'vault' | 'settings' | 'ai' | 'priorities' | 'sources';

const TITLES: Record<View, { en: string; tr: string }> = {
  chat: { en: 'Check', tr: 'Kontrol' },
  history: { en: 'History', tr: 'Geçmiş' },
  catalog: { en: 'Catalog', tr: 'Katalog' },
  prices: { en: 'Tracking', tr: 'Takip' },
  compare: { en: 'Compare', tr: 'Karşılaştır' },
  vault: { en: 'Your things', tr: 'Eşyaların' },
  settings: { en: 'Settings', tr: 'Ayarlar' },
  ai: { en: 'AI source', tr: 'Yapay zekâ kaynağı' },
  priorities: { en: 'Priorities', tr: 'Öncelikler' },
  sources: { en: 'Your sources', tr: 'Kaynakların' },
};

export function App(props: { surface?: 'hover' | 'sidepanel' } = {}) {
  const surface = props.surface ?? 'sidepanel';
  const [settings, setSettings] = useState<Settings | null>(null);
  const [session, setSession] = useState<StoredSession | null>(null);
  const [view, setView] = useState<View>('chat');
  const [pending, setPending] = useState<PendingHandoff | null>(null);
  const [opened, setOpened] = useState<ThreadRecord | null>(null);
  const [chatTitle, setChatTitle] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [compareItems, setCompareItems] = useCompareItems();
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  const [bootError, setBootError] = useState('');
  const tips = useTooltips();

  useEffect(() => {
    void loadSettings().then(async (loaded) => {
      const next = withDevSeed(loaded);
      if (next !== loaded) await saveSettings(next);
      setSettings(next);
      setLanguage(next.language);
      document.documentElement.lang = next.language;
      const stored = await loadSession();
      setSession(stored);
      if (!next.firstRun) {
        if (next.route === 'kriko' && !stored) {
          try {
            setSession(await createSession(next));
            setBootError('');
          } catch (error) {
            setBootError(error instanceof Error ? error.message : (next.language === 'tr' ? 'Kriko servisine ulaşılamadı.' : 'The Kriko service could not be reached.'));
          }
        } else if (stored) {
          void refreshAccount(next).then((fresh) => {
            setSession(fresh);
            setBootError('');
          });
        }
      }
    });
    const unsubscribe = subscribeSettings((next) => {
      setSettings(next);
      setLanguage(next.language);
      document.documentElement.lang = next.language;
    });
    const readPending = () => {
      void browser.storage.local.get(PENDING_KEY).then((stored) => {
        const value = stored[PENDING_KEY] as { question?: unknown; product?: unknown; at?: unknown } | undefined;
        const decision = pendingDecision(value, Date.now(), document.visibilityState === 'visible');
        if (decision === 'drop') {
          void browser.storage.local.remove(PENDING_KEY);
          return;
        }
        if (decision !== 'take' || typeof value?.question !== 'string') return;
        setPending({ question: value.question, ...(value.product && typeof value.product === 'object' ? { product: value.product as KPlanItem } : {}) });
        setView('chat');
      });
    };
    readPending();
    const onStorage = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && changes[PENDING_KEY]) readPending();
    };
    browser.storage.onChanged.addListener(onStorage);
    const onVisible = () => {
      if (document.visibilityState === 'visible') readPending();
    };
    document.addEventListener('visibilitychange', onVisible);
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onMedia = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media?.addEventListener('change', onMedia);
    return () => {
      unsubscribe();
      browser.storage.onChanged.removeListener(onStorage);
      document.removeEventListener('visibilitychange', onVisible);
      media?.removeEventListener('change', onMedia);
    };
  }, []);

  const theme = settings?.theme ?? 'system';
  const transparency = surface === 'hover' ? (settings?.transparency ?? 'subtle') : 'solid';
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  const mode = dark ? 'dark' : 'light';
  useEffect(() => applyTheme(mode, transparency), [mode, transparency]);
  const vars = useMemo(() => cssVars(mode) as CSSProperties, [mode]);
  const compareWide = view === 'compare' && compareItems.length >= 2;
  useEffect(() => {
    if (surface !== 'hover') return;
    postToParent('width', compareWide ? 1 : 0);
  }, [compareWide, surface]);
  const openCompareWindow = () => {
    void sendMessage({
      type: 'compare:open',
      payload: comparePayloadFor(compareItems, compareItems[0]?.title ?? 'Kriko'),
      panelWidth: window.innerWidth,
      top: Math.max(0, window.screenY + 40),
      workArea: { left: 0, top: 0, width: window.screen.availWidth, height: window.screen.availHeight },
    });
  };
  const postToParent = (type: 'close' | 'minimize' | 'drag' | 'dragstart' | 'dragend' | 'compact' | 'width', dx = 0, dy = 0) => {
    if (surface !== 'hover') return;
    window.parent?.postMessage({ kriko: type, dx, dy }, '*');
  };
  useEffect(() => {
    if (surface !== 'hover') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') postToParent('minimize');
      if (event.key !== 'Tab') return;
      const focusable = Array.from(document.querySelectorAll<HTMLElement>(
        'button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [surface]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [drawerOpen]);
  const startDrag = (event: ReactPointerEvent) => {
    if (surface !== 'hover' || event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button,a,input,textarea,select') && !target.closest('.grip-head')) return;
    event.preventDefault();
    postToParent('dragstart', event.screenX, event.screenY);
    const end = () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      postToParent('dragend');
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const save = async (patch: Partial<Settings>) => {
    const next = await updateSettings(patch);
    setSettings(next);
    setLanguage(next.language);
    document.documentElement.lang = next.language;
    return next;
  };
  const updateSession = (next: StoredSession | null) => {
    setSession(next);
    if (next) setBootError('');
  };

  if (!settings) {
    return <div className="app" data-theme={mode} style={vars}><div className="screen"><p className="muted">Kriko…</p></div></div>;
  }
  const tr = settings.language === 'tr';

  if (settings.firstRun) {
    return (
      <div className="app" data-theme={mode} style={vars}>
        <FirstRun
          settings={settings}
          onDone={(patch) => void save(patch).then(async (next) => {
            setView('chat');
            if (next.route === 'kriko' && !session) {
              try {
                updateSession(await createSession(next));
              } catch (error) {
                setBootError(error instanceof Error ? error.message : (next.language === 'tr' ? 'Kriko servisine ulaşılamadı.' : 'The Kriko service could not be reached.'));
              }
            }
          })}
        />
      </div>
    );
  }

  const consumePending = () => {
    setPending(null);
    void browser.storage.local.remove(PENDING_KEY);
  };
  const back = () => {
    setDrawerOpen(false);
    if (view === 'ai' || view === 'priorities' || view === 'sources') setView('settings');
    else setView('chat');
  };
  const context = view === 'chat' ? chatTitle : (tr ? TITLES[view].tr : TITLES[view].en);

  return (
    <div className="app" data-theme={mode} data-transparency={transparency} style={vars} ref={tips.ref}>
      <header
        className="topbar"
        onPointerDown={startDrag}
        onDoubleClick={(event) => {
          if ((event.target as HTMLElement).closest('button,a,input,textarea,select')) return;
          postToParent('compact');
        }}
      >
        {surface === 'hover' && (
          <button
            type="button"
            className="icon-button grip-head"
            aria-label={tr ? 'Paneli taşı' : 'Move panel'}
            onPointerDown={(event) => { event.stopPropagation(); startDrag(event); }}
            onKeyDown={(event) => {
              const step = event.shiftKey ? 24 : 8;
              if (event.key === 'ArrowLeft') postToParent('drag', -step, 0);
              else if (event.key === 'ArrowRight') postToParent('drag', step, 0);
              else if (event.key === 'ArrowUp') postToParent('drag', 0, -step);
              else if (event.key === 'ArrowDown') postToParent('drag', 0, step);
              else return;
              event.preventDefault();
            }}
          >
            <Icon name="grip" size={16} />
          </button>
        )}
        {view !== 'chat' && (
          <button type="button" className="icon-button tip" data-tip={tr ? 'Geri' : 'Back'} onClick={back} aria-label={tr ? 'Geri' : 'Back'}><Icon name="left" size={17} /></button>
        )}
        <div className="brand">
          <BrandMark size={26} />
          {context && <span className="brand-context">{context}</span>}
        </div>
        <div className="topbar-tools">
          <button
            type="button"
            className="icon-button tip"
            data-tip={tr ? 'Geçmiş' : 'History'}
            aria-label={tr ? 'Geçmiş' : 'History'}
            aria-current={drawerOpen ? 'page' : undefined}
            onClick={() => setDrawerOpen((open) => !open)}
          >
            <Icon name="history" size={17} />
          </button>
          <button
            type="button"
            className="icon-button tip"
            data-tip={tr ? 'Ayarlar' : 'Settings'}
            aria-label={tr ? 'Ayarlar' : 'Settings'}
            aria-current={view === 'settings' ? 'page' : undefined}
            onClick={() => { setDrawerOpen(false); setView('settings'); }}
          >
            <Icon name="more" size={17} />
          </button>
          {surface === 'hover' && (
            <>
              <button type="button" className="icon-button tip" data-tip={tr ? 'Küçült' : 'Minimise'} aria-label={tr ? 'Küçült' : 'Minimise'} onClick={() => postToParent('minimize')}>
                <Icon name="minus" size={17} />
              </button>
              <button type="button" className="icon-button tip" data-tip={tr ? 'Kapat' : 'Close'} aria-label={tr ? 'Kapat' : 'Close'} onClick={() => postToParent('close')}>
                <Icon name="close" size={15} />
              </button>
            </>
          )}
        </div>
      </header>
      {bootError && <div className="boot-banner" role="alert"><p className="error">{bootError}</p></div>}
      <div className="chat-slot" hidden={view !== 'chat'}>
        <ChatView
          settings={settings}
          session={session}
          onSession={updateSession}
          onSettings={save}
          pending={pending}
          onConsumePending={consumePending}
          opened={opened}
          onOpened={() => setOpened(null)}
          onOpenView={setView}
          onTitle={setChatTitle}
        />
      </div>
      {view === 'history' && (
        <HistoryView
          language={settings.language}
          onOpen={(thread) => { setOpened(thread); setView('chat'); }}
          onAsk={() => { setOpened(newThread('')); setView('chat'); }}
        />
      )}
      {drawerOpen && (
        <div className="drawer-scrim" role="presentation" onClick={() => setDrawerOpen(false)}>
          <aside className="drawer" role="dialog" aria-modal="true" aria-label={tr ? 'Sohbet geçmişi' : 'Chat history'} onClick={(event) => event.stopPropagation()}>
            <HistoryView
              as="div"
              language={settings.language}
              onOpen={(thread) => { setOpened(thread); setView('chat'); setDrawerOpen(false); }}
              onAsk={() => { setOpened(newThread('')); setView('chat'); setDrawerOpen(false); }}
            />
          </aside>
        </div>
      )}
      {view === 'catalog' && (
        <CatalogView language={settings.language} onAsk={(question) => { setPending({ question }); setView('chat'); }} />
      )}
      {view === 'prices' && (
        <PricesView settings={settings} session={session} onSession={updateSession} />
      )}
      {view === 'vault' && <VaultView language={settings.language} defaultCurrency={settings.currency} />}
      {view === 'compare' && (
        <CompareView
          settings={settings}
          session={session}
          onSession={updateSession}
          items={compareItems}
          setItems={setCompareItems}
          onOpenPopup={openCompareWindow}
          onAskCompare={(question) => { setPending({ question }); setView('chat'); }}
        />
      )}
      {view === 'settings' && (
        <SettingsHome
          language={settings.language}
          onOpen={(next) => setView(next)}
        />
      )}
      {view === 'ai' && (
        <SettingsView
          settings={settings}
          session={session}
          onSave={save}
          onSession={updateSession}
          onQuota={() => {
            void (async () => {
              const fresh = session ? await refreshAccount(settings) : null;
              if (fresh) {
                updateSession(fresh);
                return;
              }
              if (settings.route === 'kriko') {
                const created = await createSession(settings, true).catch(() => null);
                if (created) updateSession(created);
              }
            })();
          }}
        />
      )}
      {view === 'priorities' && <PrioritiesView language={settings.language} />}
      {view === 'sources' && <SourcesView language={settings.language} />}
      <TabBar
        active={view}
        language={settings.language}
        compareCount={compareItems.length}
        onSelect={(next) => { setView(next); setDrawerOpen(false); }}
      />
    </div>
  );
}
