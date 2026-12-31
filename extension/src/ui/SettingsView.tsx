import { useEffect, useId, useState } from 'react';
import { browser } from 'wxt/browser';
import { CURRENCIES, type Currency } from '@engine/currency';

import { clearSession, createSession, quotaLabel, signInWithGoogle, type StoredSession } from '../engine-bridge/session';
import { discoverLocalModels } from '../providers/local';
import { requestProviderOrigins } from '../providers/permissions';
import { consent } from '../telemetry/share';
import { AgentsSettings } from './AgentsSettings';
import { MagnetSettings } from './MagnetSettings';
import { planLabel } from './upgrade';
import {
  isLocalProvider,
  OWN_PROVIDER_DEFAULT_MODEL,
  OWN_PROVIDER_LABEL,
  OWN_PROVIDER_MODELS,
  SEARCH_PROVIDER_LABEL,
  type OwnProvider,
  type PanelTransparency,
  type SearchProvider,
  type Settings,
} from '../providers/types';

const GOOGLE_CLIENT_ID = (import.meta.env.WXT_GOOGLE_CLIENT_ID as string | undefined) ?? '';

const LOCAL_DEFAULT_BASE: Partial<Record<OwnProvider, string>> = {
  ollama: 'http://localhost:11434/v1',
  lmstudio: 'http://localhost:1234/v1',
  llamacpp: 'http://localhost:8080/v1',
};

export function SettingsView(props: {
  settings: Settings;
  session: StoredSession | null;
  onSave: (patch: Partial<Settings>) => Promise<Settings>;
  onSession: (session: StoredSession | null) => void;
  onQuota: () => void;
}) {
  const tr = props.settings.language === 'tr';
  const idPrefix = useId();
  const [draft, setDraft] = useState<Settings>(props.settings);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const [localModels, setLocalModels] = useState<string[]>([]);
  const [probingLocal, setProbingLocal] = useState(false);

  useEffect(() => setDraft(props.settings), [props.settings]);

  const set = (patch: Partial<Settings>) => setDraft((current) => ({ ...current, ...patch }));

  const persist = async (patch: Partial<Settings>, requestOrigins = false): Promise<Settings> => {
    setError('');
    if (requestOrigins) {
      const candidate = { ...draft, ...patch };
      void requestProviderOrigins(candidate);
    }
    const next = await props.onSave(patch);
    setDraft(next);
    if (patch.route === 'kriko' && !props.session) {
      void createSession(next).then(props.onSession).catch((failure: unknown) => {
        setError(failure instanceof Error ? failure.message : (next.language === 'tr' ? 'Kriko servisine ulaşılamadı.' : 'The Kriko service could not be reached.'));
      });
    }
    setSaved(next.language === 'tr' ? 'Kaydedildi' : 'Saved');
    window.setTimeout(() => setSaved(''), 1600);
    return next;
  };
  const toggleAnySite = async () => {
    if (draft.nudge.anySite) {
      await persist({ nudge: { ...draft.nudge, anySite: false } });
      return;
    }
    const granted = await browser.permissions.request({ origins: ['https://*/*'] });
    if (granted) await persist({ nudge: { ...draft.nudge, anySite: true } });
  };

  const toggleNotifications = async () => {
    if (draft.notifications) {
      await persist({ notifications: false });
      return;
    }
    const granted = await browser.permissions.request({ permissions: ['notifications'] });
    if (granted) await persist({ notifications: true });
  };

  const toggleTelemetry = async (usage: boolean) => {
    const telemetry = { usage, content: usage ? draft.telemetry.content : false };
    const next = await persist({ telemetry });
    if (props.session) await consent(next, props.session, usage, telemetry.content);
  };

  const signIn = async () => {
    setError('');
    try {
      const session = await signInWithGoogle(draft, GOOGLE_CLIENT_ID);
      props.onSession(session);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : (tr ? 'Google ile giriş başarısız.' : 'Google sign-in failed.'));
    }
  };

  const scanLocalModels = async () => {
    setProbingLocal(true);
    setError('');
    try {
      await requestProviderOrigins(draft);
      const res = await discoverLocalModels(draft.own.provider, draft.own.baseUrl);
      if (!res.ok) {
        setLocalModels([]);
        setError(res.error ?? (tr ? 'Yerel sunucuya ulaşılamadı.' : 'Could not reach local server.'));
      } else {
        setLocalModels(res.models);
        if (res.models.length && !res.models.includes(draft.own.model)) {
          await persist({ own: { ...draft.own, model: res.models[0] } });
        }
      }
    } finally {
      setProbingLocal(false);
    }
  };

  const localOwn = isLocalProvider(draft.own.provider);
  const usingMagnet = draft.search.provider === 'magnet' || draft.search.backup === 'magnet';
  const manifestVersion = browser.runtime.getManifest?.().version;

  return (
    <main className="screen">
      <div className="spread">
        <h1 className="screen-title">{tr ? 'Yapay zekâ kaynağı' : 'AI source'}</h1>
        {saved && <span className="faint" role="status">{saved}</span>}
      </div>
      <p className="screen-sub">
        {tr ? 'Hangi modelin yanıt ürettiğini sen seçersin. Anahtar yalnızca bu tarayıcıda kalır.' : 'You choose which model answers. The key stays in this browser.'}
      </p>
      {error && <p className="error">{error}</p>}

      <section className="card stack">
        <span className="label">{tr ? 'Görünüm' : 'Interface'}</span>
        <div className="field">
          <span>{tr ? 'Dil' : 'Language'}</span>
          <div className="segmented">
            <button type="button" aria-pressed={draft.language === 'tr'} onClick={() => void persist({ language: 'tr' })}>Türkçe</button>
            <button type="button" aria-pressed={draft.language === 'en'} onClick={() => void persist({ language: 'en' })}>English</button>
          </div>
        </div>
        <div className="field">
          <span>{tr ? 'Tema' : 'Theme'}</span>
          <div className="segmented">
            {(['system', 'light', 'dark'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={draft.theme === value} onClick={() => void persist({ theme: value })}>
                {value === 'system' ? (tr ? 'Sistem' : 'System') : value === 'light' ? (tr ? 'Açık' : 'Light') : (tr ? 'Koyu' : 'Dark')}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-currency`} className="label">{tr ? 'Para birimi' : 'Currency'}</label>
          <select id={`${idPrefix}-currency`} className="select" value={draft.currency} onChange={(event) => void persist({ currency: event.target.value as Currency })}>
            {CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
        </div>
        <div className="field">
          <span>{tr ? 'Yüzen panel saydamlığı' : 'Hover panel transparency'}</span>
          <span className="hint">{tr ? 'Yüzen pencerede arka plan saydamlığını ayarlar.' : 'Controls frosted translucency for the floating panel over pages.'}</span>
          <div className="segmented">
            {(['solid', 'subtle', 'glass'] as const satisfies readonly PanelTransparency[]).map((value) => (
              <button key={value} type="button" aria-pressed={(draft.transparency ?? 'subtle') === value} onClick={() => void persist({ transparency: value })}>
                {value === 'solid' ? (tr ? 'Opak' : 'Solid') : value === 'subtle' ? (tr ? 'Hafif' : 'Subtle') : (tr ? 'Cam' : 'Glass')}
              </button>
            ))}
          </div>
        </div>
        <Toggle
          label={tr ? 'Yan panelde aç' : 'Open in the side panel'}
          hint={tr ? 'Kapalıyken Kriko sayfanın üstünde yüzen panelde açılır.' : 'When off, Kriko opens in the floating panel over the page.'}
          checked={draft.surface === 'sidepanel'}
          onChange={(checked) => void persist({ surface: checked ? 'sidepanel' : 'hover' })}
        />
      </section>

      <section className="card stack">
        <span className="label">{tr ? 'Yanıt yolu' : 'Answer route'}</span>
        <div className="segmented">
          {(['kriko', 'chrome', 'own', 'agent'] as const).map((route) => (
            <button key={route} type="button" aria-pressed={draft.route === route} onClick={() => void persist({ route }, route === 'own')}>
              {route === 'kriko' ? (tr ? 'Kriko ücretsiz' : 'Kriko free') : route === 'chrome' ? 'Chrome AI' : route === 'agent' ? (tr ? 'Bilgisayarımdaki ajan' : 'Agent on this computer') : (tr ? 'Kendi anahtarım' : 'Own key')}
            </button>
          ))}
        </div>
        {draft.route === 'kriko' && (
          <div className="stack">
            <span className="hint">{tr ? 'Ücretsiz katman, telefonla aynı hesabı paylaşır.' : 'The free tier shares its allowance with the phone.'}</span>
            <div className="spread">
              <div className="quota-stack">
                <span className="quota-label">{planLabel(props.session?.plan, draft.language)}</span>
                <span className="quota">{quotaLabel(props.session?.quota ?? null, draft.language)}</span>
              </div>
              <button type="button" className="button ghost small" onClick={props.onQuota}>{tr ? 'Yenile' : 'Refresh'}</button>
            </div>
            {props.session
              ? <button type="button" className="button danger small" onClick={() => void clearSession().then(() => props.onSession(null))}>{tr ? 'Oturumu kapat' : 'Sign out'}</button>
              : <span className="hint">{tr ? 'Anonim kurulum olarak başlandı.' : 'Started as an anonymous install.'}</span>}
            {GOOGLE_CLIENT_ID && (
              <button type="button" className="button ghost small" onClick={() => void signIn()}>
                {tr ? 'Google ile giriş yap' : 'Sign in with Google'}
              </button>
            )}
          </div>
        )}
        {draft.route === 'own' && (
          <div className="stack">
            <div className="field">
              <label htmlFor={`${idPrefix}-provider`} className="label">{tr ? 'Sağlayıcı' : 'Provider'}</label>
              <select
                id={`${idPrefix}-provider`}
                className="select"
                value={draft.own.provider}
                onChange={(event) => {
                  const provider = event.target.value as OwnProvider;
                  setLocalModels([]);
                  void persist({ own: { ...draft.own, provider, baseUrl: '', model: OWN_PROVIDER_DEFAULT_MODEL[provider] } }, true);
                }}
              >
                {(Object.keys(OWN_PROVIDER_LABEL) as OwnProvider[]).map((id) => <option key={id} value={id}>{OWN_PROVIDER_LABEL[id]}</option>)}
              </select>
            </div>
            {!localOwn ? (
              <div className="field">
                <label htmlFor={`${idPrefix}-api-key`} className="label">{tr ? 'API anahtarı' : 'API key'}</label>
                <input
                  id={`${idPrefix}-api-key`}
                  className="input"
                  type="password"
                  autoComplete="off"
                  value={draft.own.apiKey}
                  placeholder={draft.own.apiKey ? (tr ? 'Anahtar kayıtlı' : 'Key saved') : (tr ? 'API anahtarını yapıştır' : 'Paste API key')}
                  onChange={(event) => set({ own: { ...draft.own, apiKey: event.target.value } })}
                  onBlur={() => void persist({ own: draft.own })}
                />
                <span className="hint">{tr ? 'Yalnızca bu tarayıcıda; seçtiğin sağlayıcıdan başka yere gitmez.' : 'In this browser only; it goes nowhere except the provider you chose.'}</span>
              </div>
            ) : (
              <div className="stack">
                <div className="spread">
                  <span className="hint">{tr ? 'Yerel sunucu: API anahtarı gerekmez.' : 'Local runtime: no API key required.'}</span>
                  <button type="button" className="button ghost small" disabled={probingLocal} onClick={() => void scanLocalModels()}>
                    {probingLocal ? (tr ? 'Taranıyor…' : 'Scanning…') : (tr ? 'Modelleri tara' : 'Detect models')}
                  </button>
                </div>
                {localModels.length > 0 && (
                  <div className="row wrap">
                    {localModels.slice(0, 8).map((id) => (
                      <button
                        key={id}
                        type="button"
                        className="chip"
                        aria-pressed={draft.own.model === id}
                        onClick={() => void persist({ own: { ...draft.own, model: id } })}
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="field">
              <label htmlFor={`${idPrefix}-model`} className="label">{tr ? 'Model' : 'Model'}</label>
              {OWN_PROVIDER_MODELS[draft.own.provider] && !localOwn ? (
                <select
                  id={`${idPrefix}-model`}
                  className="select"
                  value={draft.own.model}
                  onChange={(event) => void persist({ own: { ...draft.own, model: event.target.value } })}
                >
                  {OWN_PROVIDER_MODELS[draft.own.provider]!.map((preset) => (
                    <option key={preset.id} value={preset.id}>{preset.label}</option>
                  ))}
                </select>
              ) : (
                <input id={`${idPrefix}-model`} className="input" value={draft.own.model} onChange={(event) => set({ own: { ...draft.own, model: event.target.value } })} onBlur={() => void persist({ own: draft.own })} />
              )}
            </div>
            <div className="field">
              <label htmlFor={`${idPrefix}-base-url`} className="label">{tr ? 'Sunucu adresi' : 'Base URL'}</label>
              <input
                id={`${idPrefix}-base-url`}
                className="input"
                value={draft.own.baseUrl}
                placeholder={LOCAL_DEFAULT_BASE[draft.own.provider] ?? 'https://…'}
                onChange={(event) => set({ own: { ...draft.own, baseUrl: event.target.value } })}
                onBlur={() => void persist({ own: draft.own }, true)}
              />
              <span className="hint">
                {localOwn
                  ? (tr ? 'Boş bırakılırsa varsayılan yerel adres kullanılır. Ollama için OLLAMA_ORIGINS=* gerekir.' : 'Leave blank for default local port. Ollama needs OLLAMA_ORIGINS=* for browser calls.')
                  : (tr ? 'OpenAI uyumlu bir uç nokta için isteğe bağlı.' : 'Optional for an OpenAI-compatible endpoint.')}
              </span>
            </div>
            {draft.own.apiKey && (
              <button type="button" className="button danger small" onClick={() => void persist({ own: { ...draft.own, apiKey: '' } })}>
                {tr ? 'Anahtarı sil' : 'Remove key'}
              </button>
            )}
          </div>
        )}
        {draft.route === 'agent' && <AgentsSettings settings={draft} onSave={persist} />}
        <div className="field">
          <label htmlFor={`${idPrefix}-search`} className="label">{tr ? 'Arama' : 'Search'}</label>
          <select
            id={`${idPrefix}-search`}
            className="select"
            value={draft.search.provider}
            onChange={(event) => {
              const nextProvider = event.target.value as SearchProvider;
              void persist({ search: { ...draft.search, provider: nextProvider } }, nextProvider !== 'kriko');
            }}
          >
            {(Object.keys(SEARCH_PROVIDER_LABEL) as SearchProvider[]).map((id) => <option key={id} value={id}>{SEARCH_PROVIDER_LABEL[id]}</option>)}
          </select>
          {draft.search.provider !== 'kriko' && draft.search.provider !== 'magnet' && (
            <input
              className="input"
              type="password"
              autoComplete="off"
              aria-label={tr ? 'Arama API anahtarı' : 'Search API key'}
              value={draft.search.apiKey}
              placeholder={tr ? 'Arama API anahtarı' : 'Search API key'}
              onChange={(event) => set({ search: { ...draft.search, apiKey: event.target.value } })}
              onBlur={() => void persist({ search: draft.search }, true)}
            />
          )}
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-backup`} className="label">{tr ? 'Yedek arama' : 'Backup search'}</label>
          <select
            id={`${idPrefix}-backup`}
            className="select"
            value={draft.search.backup}
            onChange={(event) => {
              const nextBackup = event.target.value as SearchProvider;
              void persist({ search: { ...draft.search, backup: nextBackup } }, nextBackup !== 'kriko');
            }}
          >
            {(Object.keys(SEARCH_PROVIDER_LABEL) as SearchProvider[]).map((id) => <option key={id} value={id}>{SEARCH_PROVIDER_LABEL[id]}</option>)}
          </select>
          {draft.search.backup !== 'kriko' && draft.search.backup !== 'magnet' && (
            <input
              className="input"
              type="password"
              autoComplete="off"
              aria-label={tr ? 'Yedek arama API anahtarı' : 'Backup search API key'}
              value={draft.search.backupApiKey}
              placeholder={tr ? 'Yedek arama API anahtarı' : 'Backup search API key'}
              onChange={(event) => set({ search: { ...draft.search, backupApiKey: event.target.value } })}
              onBlur={() => void persist({ search: draft.search }, true)}
            />
          )}
          <span className="hint">{tr ? 'Birincil hata verirse veya sonuç bulamazsa aynı sorgu bir kez yedeğe gider.' : 'If the primary errors or finds nothing, the same query goes to the backup once.'}</span>
        </div>
        {usingMagnet && <MagnetSettings settings={draft} onSave={persist} />}
      </section>

      <section className="card stack">
        <span className="label">{tr ? 'Mağaza önerisi' : 'Retailer nudge'}</span>
        <Toggle
          label={tr ? 'Ürün sayfalarında öneri göster' : 'Show the pill on product pages'}
          hint={tr ? 'Tespit cihazda kalır; hiçbir şey gönderilmez.' : 'Detection stays on the device; nothing is sent.'}
          checked={draft.nudge.global}
          onChange={(value) => void persist({ nudge: { ...draft.nudge, global: value } })}
        />
        <Toggle
          label={tr ? 'Tüm sitelerde izin ver' : 'Allow on any site'}
          hint={tr ? 'Mağaza listesinin dışındaki siteler için ek izin ister.' : 'Asks for the extra permission on sites outside the retailer list.'}
          checked={draft.nudge.anySite}
          onChange={() => void toggleAnySite()}
        />
        {draft.nudge.sitesOff.length > 0 && (
          <div className="field">
            <span>{tr ? 'Kapatılan siteler' : 'Turned off on'}</span>
            <div className="row wrap">
              {draft.nudge.sitesOff.map((site) => (
                <button
                  key={site}
                  type="button"
                  className="chip"
                  aria-label={tr ? `${site} için öneriyi yeniden aç` : `Turn the pill back on for ${site}`}
                  onClick={() => void persist({ nudge: { ...draft.nudge, sitesOff: draft.nudge.sitesOff.filter((item) => item !== site) } })}
                >
                  {site} ×
                </button>
              ))}
            </div>
          </div>
        )}
        <Toggle
          label={tr ? 'Fiyat bildirimleri' : 'Price alerts'}
          hint={tr ? 'Bir ürünün fiyatı düştüğünde masaüstü bildirimi gönderir.' : 'Sends a desktop notification when a tracked price drops.'}
          checked={draft.notifications}
          onChange={() => void toggleNotifications()}
        />
      </section>

      <section className="card stack">
        <span className="label">{tr ? 'Gizlilik' : 'Privacy'}</span>
        <div className="stack" style={{ gap: 4 }}>
          <span className="title">{tr ? 'Mağaza bağlantıları' : 'Shop links'}</span>
          <p className="hint" data-testid="privacy-shop-links">
            {tr
              ? 'Kriko, bazı mağaza bağlantılarını açtığında komisyon kazanabilir. Bu mağazalar için eklenti, Kriko’nun ortaklık kodunu bağlantıya yalnızca sen tıkladığında ekler. Bu kod, Kriko’nun hangi ürünleri, mağazaları, fiyatları veya kaynakları gösterdiğini ya da bunların sırasını değiştirmez. Kriko önce diğer sitelerin bağlantıya koyduğu izleme kodlarını kaldırır. Mağaza veya ortaklık ağı, Kriko’dan geldiğini kendi gizlilik koşullarıyla görebilir. Kriko bağlantıyla birlikte hesap veya cihaz kimliği göndermez. Gösterilen bir bağlantı komisyon kazandırabiliyorsa bağlantıların altındaki bir not bunu söyler.'
              : 'Kriko may earn a commission when you open some shop links. For those shops, the extension adds Kriko’s affiliate code to the link only when you click it. The code does not change which products, shops, prices or sources Kriko shows, or their order. Kriko first removes the tracking codes that other sites put in the link. The shop or its affiliate network can see that you came from Kriko, under its own privacy terms. Kriko sends no account or device ID with the link. When a shown link can earn a commission, a note under the links says so.'}
          </p>
        </div>
        <Toggle
          label={tr ? 'Kullanım verilerini paylaş' : 'Share usage data'}
          hint={tr ? 'Varsayılan olarak kapalı. Sorular ve sayfa içeriği bu izne dahil değil.' : 'Off by default. Questions and page content are not included.'}
          checked={draft.telemetry.usage}
          onChange={(value) => void toggleTelemetry(value)}
        />
        <Toggle
          label={tr ? 'Soru ve yanıtları da paylaş' : 'Also share questions and answers'}
          hint={tr ? 'Sayfa adresi ve görünen içerik de eklenir. Yalnızca bu ikinci izinle gönderilir.' : 'Adds the page URL and its visible text. Only sent with this second consent.'}
          checked={draft.telemetry.content}
          disabled={!draft.telemetry.usage}
          onChange={(value) => {
            const telemetry = { ...draft.telemetry, content: value };
            void persist({ telemetry }).then((next) => props.session && consent(next, props.session, telemetry.usage, telemetry.content));
          }}
        />
      </section>

      <section className="card stack">
        <details className="setup-details">
          <summary>{tr ? 'Kurulum rehberi · BYOK, Yerel LLM & Magnet' : 'Setup guide · BYOK, Local LLM & Magnet'}</summary>
          <div className="setup-guide">
            <p className="hint">
              {tr
                ? '1) Yerel LLM (Ollama): Tarayıcı eklentisinden istek atmak için CORS izniyle başlatıp sağladığın modelleri tara:'
                : '1) Local LLM (Ollama): start with extension CORS allowed, then click Detect models above:'}
            </p>
            <code className="setup-code">OLLAMA_ORIGINS=* ollama serve</code>
            <p className="hint">
              {tr
                ? 'LM Studio için Local Server (port 1234, CORS açık) veya llama-server (--port 8080) seçebilirsin.'
                : 'For LM Studio enable Developer → Local Server (port 1234, CORS on), or run llama-server --port 8080.'}
            </p>
            <p className="hint">
              {tr
                ? '2) İsteğe bağlı yerel Kriko Magnet araması (kendi makinen üzerinde hızlı sayfa çekme ve temiz markdown):'
                : '2) On-demand local Kriko Magnet search on your machine (http://127.0.0.1:8000):'}
            </p>
            <code className="setup-code">cargo run --release -- serve --port 8000</code>
            <p className="hint">
              {tr
                ? '3) API anahtarları (OpenAI, Anthropic, Gemini, Groq, Brave, Tavily, Exa) doğrudan tarayıcıdan çağrılır; araya Kriko sunucusu girmez.'
                : '3) BYOK keys call providers directly from this browser. No Kriko server sits in between.'}
            </p>
          </div>
        </details>
      </section>

      <section className="card stack">
        <span className="label">{tr ? 'Hakkında' : 'About'}</span>
        <span className="faint">Kriko extension{manifestVersion ? ` ${manifestVersion}` : ''} · {tr ? 'abonelik yok' : 'no subscriptions'}</span>
        <span className="faint">{tr ? 'Tüm veriler bu tarayıcıda. Paylaşım yalnızca açık izinle.' : 'All data stays in this browser. Sharing only with explicit opt-in.'}</span>
      </section>
    </main>
  );
}

function Toggle(props: { label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  const inputId = useId();
  return (
    <div className="switch-row">
      <label className="switch-copy" htmlFor={inputId}>
        <b>{props.label}</b>
        {props.hint && <span>{props.hint}</span>}
      </label>
      <span className="switch">
        <input id={inputId} type="checkbox" checked={props.checked} disabled={props.disabled} onChange={(event) => props.onChange(event.target.checked)} />
        <span aria-hidden="true" />
      </span>
    </div>
  );
}
