import { useEffect, useId, useState } from 'react';
import { CURRENCIES, type Currency } from '@engine/currency';

import { firstRunCurrency, firstRunLanguage, regionCurrency } from '../i18n/resolve';
import { requestProviderOrigins } from '../providers/permissions';
import { BrandMark } from './BrandMark';
import { Bag } from './Bag';
import { hasOwnKey } from '../storage/settings';
import type { Settings } from '../providers/types';
import {
  isLocalProvider,
  OWN_PROVIDER_BASE_URL,
  OWN_PROVIDER_DEFAULT_MODEL,
  OWN_PROVIDER_LABEL,
  type OwnProvider,
} from '../providers/types';
export function FirstRun(props: { settings: Settings; onDone: (patch: Partial<Settings>) => void }) {
  const idPrefix = useId();
  const detected = firstRunLanguage();
  const [language, setLanguage] = useState<'en' | 'tr'>(detected);
  const initialCurrency = firstRunCurrency();
  const [currency, setCurrency] = useState<Currency>(initialCurrency ?? 'EUR');
  const [currencySource, setCurrencySource] = useState<'browser' | 'region' | 'ask'>(initialCurrency ? 'browser' : 'ask');
  const [route, setRoute] = useState<Settings['route']>(props.settings.route);
  const [provider, setProvider] = useState<OwnProvider>(props.settings.own.provider);
  const [apiKey, setApiKey] = useState(props.settings.own.apiKey);
  const [baseUrl, setBaseUrl] = useState(props.settings.own.baseUrl);
  const local = isLocalProvider(provider);
  const ownWithoutKey = route === 'own' && !hasOwnKey({ ...props.settings, own: { ...props.settings.own, provider, apiKey } });
  const effectiveRoute = ownWithoutKey ? 'kriko' : route;
  const tr = language === 'tr';

  useEffect(() => {
    if (currencySource !== 'ask') return;
    void regionCurrency(props.settings.gateway).then((found) => {
      if (!found) return;
      setCurrency(found);
      setCurrencySource('region');
    });
  }, [currencySource, props.settings.gateway]);

  const finish = () => {
    const patch: Partial<Settings> = {
      firstRun: false,
      language,
      currency,
      route: effectiveRoute,
      own: {
        ...props.settings.own,
        provider,
        apiKey: apiKey.trim(),
        baseUrl: baseUrl.trim(),
        model: props.settings.own.provider === provider
          ? props.settings.own.model
          : OWN_PROVIDER_DEFAULT_MODEL[provider],
      },
    };
    if (route === 'own' && !ownWithoutKey) {
      void requestProviderOrigins({
        route,
        own: patch.own!,
        search: props.settings.search,
      });
    }
    props.onDone(patch);
  };

  return (
    <div className="firstrun">
      <div className="stack">
        <div className="brand"><BrandMark size={30} /><span className="brand-context">{tr ? 'satın almadan önce kontrol' : 'check before you buy'}</span></div>
        <Bag mood="cheer" size={64} />
        <h1>{tr ? 'Bir ürünü almadan önce ne biliniyor?' : 'What is known before you buy?'}</h1>
        <p>
          {tr
            ? 'Kriko, tam ürünle bilinen sorunları gerçek kaynaklardan okur. Her bulgunun yanında kaynağı vardır.'
            : 'Kriko reads what is known to go wrong with an exact product, from real sources. Every finding has its source.'}
        </p>
      </div>

      <div className="card stack">
        <div className="field">
          <span>{tr ? 'Dil' : 'Language'}</span>
          <div className="segmented">
            <button type="button" aria-pressed={language === 'tr'} onClick={() => setLanguage('tr')}>Türkçe</button>
            <button type="button" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button>
          </div>
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-currency`} className="label">{tr ? 'Para birimi' : 'Currency'}</label>
          <select id={`${idPrefix}-currency`} className="select" value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
            {CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
          <span className="hint">
            {currencySource === 'ask'
              ? (tr ? 'Tarayıcı konumundan okunamadı; kendin seç.' : 'The browser did not name one; choose it here.')
              : currencySource === 'region'
                ? (tr ? 'Bağlantı ülkesinden önerildi.' : 'Suggested from the connection country.')
                : (tr ? 'Tarayıcı dilinden önerildi.' : 'Suggested from the browser locale.')}
          </span>
        </div>
      </div>

      <div className="card stack">
        <div className="field">
          <span>{tr ? 'Yanıtlar nereden gelsin?' : 'Where should answers come from?'}</span>
          <div className="segmented routes">
            <button type="button" aria-pressed={route === 'kriko'} onClick={() => setRoute('kriko')}>
              {tr ? 'Kriko ücretsiz' : 'Kriko free'}
            </button>
            <button type="button" aria-pressed={route === 'chrome'} onClick={() => setRoute('chrome')}>
              Chrome AI
            </button>
            <button type="button" aria-pressed={route === 'own'} onClick={() => setRoute('own')}>
              {tr ? 'Kendi anahtarım' : 'Own key'}
            </button>
          </div>
        </div>
        {route === 'kriko' && (
          <p className="hint">
            {tr
              ? 'Ücretsiz plan aylık bir kontrol hakkı verir; kayıt gerekmez. Plus ve Pro telefon uygulamasından alınır, Google ile oturum açınca burada da geçer.'
              : 'The free plan is a monthly allowance of checks, no sign-up needed. Plus and Pro are bought in the phone app and apply here once you sign in.'}
          </p>
        )}
        {route === 'chrome' && (
          <p className="hint">
            {tr
              ? 'Yalnızca Chrome; model cihazda çalışır. Arama için Kriko ücretsiz veya bir arama anahtarı gerekir.'
              : 'Chrome only; the model runs on-device. Search still needs Kriko free or a search key.'}
          </p>
        )}
        {route === 'own' && (
          <div className="stack">
            <div className="field">
              <label htmlFor={`${idPrefix}-provider`} className="label">{tr ? 'Sağlayıcı' : 'Provider'}</label>
              <select
                id={`${idPrefix}-provider`}
                className="select"
                value={provider}
                onChange={(event) => {
                  setProvider(event.target.value as OwnProvider);
                  setBaseUrl('');
                }}
              >
                {(Object.keys(OWN_PROVIDER_LABEL) as OwnProvider[]).map((id) => (
                  <option key={id} value={id}>{OWN_PROVIDER_LABEL[id]}</option>
                ))}
              </select>
            </div>
            {local && (
              <div className="field">
                <label htmlFor={`${idPrefix}-base`} className="label">{tr ? 'Sunucu adresi' : 'Base URL'}</label>
                <input
                  id={`${idPrefix}-base`}
                  className="input"
                  value={baseUrl}
                  placeholder={OWN_PROVIDER_BASE_URL[provider] ?? 'http://localhost:11434/v1'}
                  onChange={(event) => setBaseUrl(event.target.value)}
                />
              </div>
            )}
            <div className="field">
              <label htmlFor={`${idPrefix}-key`} className="label">
                {isLocalProvider(provider)
                  ? (tr ? 'API anahtarı (isteğe bağlı)' : 'API key (optional)')
                  : (tr ? 'API anahtarı' : 'API key')}
              </label>
              <input
                id={`${idPrefix}-key`}
                className="input"
                type="password"
                value={apiKey}
                placeholder={isLocalProvider(provider) ? (tr ? 'Yerel modelde gerekmez' : 'Not required for local models') : ''}
                onChange={(event) => setApiKey(event.target.value)}
                autoComplete="off"
              />
              <span className="hint">
                {isLocalProvider(provider)
                  ? (tr
                      ? 'Varsayılan yerel sunucuya bağlanır; anahtar olmadan da çalışır.'
                      : 'Connects directly to your local server; works without an API key.')
                  : (tr ? 'Anahtar yalnızca bu tarayıcıda kalır.' : 'The key stays in this browser.')}
              </span>
            </div>
          </div>
        )}
        {ownWithoutKey && (
          <p className="hint">
            {tr
              ? 'Anahtar girmeden Başla dersen ücretsiz plan açılır; anahtarı sonra Ayarlar’dan ekleyebilirsin.'
              : 'Without a key, Start opens the free plan; you can add a key later in Settings.'}
          </p>
        )}
      </div>

      <button type="button" className="button" onClick={finish}>
        {ownWithoutKey
          ? (tr ? 'Ücretsiz planla başla' : 'Start with the free plan')
          : (tr ? 'Başla' : 'Start')}
      </button>
    </div>
  );
}
