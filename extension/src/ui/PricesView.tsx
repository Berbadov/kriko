import { useEffect, useState } from 'react';
import { CURRENCIES } from '@engine/currency';

import { dropPercent, LOWEST_WINDOW_MS, lowestSince, type PriceWatch } from '@engine/priceTrackingCore';
import { loadMagnetAccount } from '../account/magnet';
import { createSession, type StoredSession } from '../engine-bridge/session';
import { checkDueWatches } from '../prices/check';
import { addWatch, loadWatches, removeWatch, updateWatch } from '../prices/store';
import type { Settings } from '../providers/types';
import { sendMessage, type PageReadResult } from '../lib/messaging';
import { AffiliateNote, ShopLink } from './ShopLink';
import { Bag } from './Bag';

const INTERVALS = [1, 6, 12, 24, 72, 168];

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.slice(0, 40);
  }
}

export function PricesView(props: {
  settings: Settings;
  session: StoredSession | null;
  onSession?: (session: StoredSession) => void;
}) {
  const tr = props.settings.language === 'tr';
  const [watches, setWatches] = useState<PriceWatch[]>([]);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(props.settings.currency);
  const [interval, setInterval] = useState(24);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const load = () => void loadWatches().then(setWatches);
  useEffect(load, []);

  const fromPage = async () => {
    setError('');
    const result = await sendMessage<PageReadResult>({ type: 'page:read' }).catch(() => null);
    if (!result?.product) {
      setError(tr ? 'Bu sayfada ürün bulunamadı.' : 'No product found on this page.');
      return;
    }
    setName(result.product.title);
    setCurrency(result.product.currency || props.settings.currency);
    setUrl(result.product.url);
  };

  const runCheck = async (ids?: readonly string[]) => {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      let activeSession = props.session;
      if ((props.settings.search.provider === 'kriko' || props.settings.route === 'kriko') && !activeSession) {
        activeSession = await createSession(props.settings);
        props.onSession?.(activeSession);
      }
      const account = await loadMagnetAccount().catch(() => null);
      const next = await checkDueWatches(props.settings, activeSession, props.settings.language, true, account, ids);
      setWatches(next);
      const checked = next.filter((watch) => (ids ? ids.includes(watch.id) : !watch.paused));
      const failed = checked.filter((watch) => watch.lastError).length;
      if (!checked.length) setStatus(tr ? 'Kontrol edilecek ürün yok.' : 'No products to check.');
      else if (failed) setError(tr ? `${failed} üründe fiyat okunamadı. Ayrıntı satırda.` : `${failed} of ${checked.length} could not be read. Details are on each row.`);
      else setStatus(tr ? 'Kontrol tamamlandı.' : 'Check finished.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : (tr ? 'Kontrol başarısız oldu.' : 'The check failed.'));
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    setError('');
    try {
      const next = await addWatch({ name, currency, intervalHours: interval, url });
      setName('');
      setUrl('');
      setWatches(next);
      void runCheck([next[0].id]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : (tr ? 'Takip eklenemedi.' : 'The watch could not be added.'));
    }
  };

  const checkNow = () => runCheck();

  const detail = (watch: PriceWatch) => {
    const history = watch.history ?? [];
    const previous = history.length > 1 ? history[history.length - 2].price : null;
    const lowest = lowestSince(history, Date.now() - LOWEST_WINDOW_MS);
    const change = watch.lastPrice !== null && previous ? dropPercent(previous, watch.lastPrice) : 0;
    return { previous, lowest, change };
  };

  return (
    <main className="screen">
      <div className="spread">
        <h1 className="screen-title">{tr ? 'Takip' : 'Tracking'}</h1>
        <span className="faint">{watches.length} {tr ? 'ürün' : watches.length === 1 ? 'product' : 'products'}</span>
      </div>
      <p className="screen-sub">
        {tr ? 'Fiyatlar arka planda, her ürünün kendi aralığında kontrol edilir. Yeni eklenen ürün hemen kontrol edilir.' : 'Prices are checked in the background on each product’s own interval. A new product is checked straight away.'}
      </p>

      <section className="card stack">
        <div className="spread">
          <span className="label">{tr ? 'Ürün ekle' : 'Add a product'}</span>
          {watches.length > 0 && (
            <button type="button" className="button ghost small" onClick={() => void checkNow()} disabled={busy}>
              {busy ? '…' : tr ? 'Şimdi kontrol et' : 'Check now'}
            </button>
          )}
        </div>
        <div className="row wrap">
          <button type="button" className="button ghost" onClick={() => void fromPage()}>{tr ? 'Bu sayfadan' : 'From this page'}</button>
          {url && (
            <button
              type="button"
              className="chip"
              aria-label={tr ? 'Sayfa bağlantısını temizle' : 'Clear the page link'}
              onClick={() => setUrl('')}
            >
              {hostLabel(url)} ×
            </button>
          )}
        </div>
        <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder={tr ? 'Ürün adı' : 'Product name'} aria-label={tr ? 'Ürün adı' : 'Product name'} />
        <div className="row wrap">
          <select className="select" style={{ flex: '0 0 96px' }} value={currency} onChange={(event) => setCurrency(event.target.value)} aria-label={tr ? 'Para birimi' : 'Currency'}>
            {CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
          <select className="select grow" value={interval} onChange={(event) => setInterval(Number(event.target.value))} aria-label={tr ? 'Aralık' : 'Interval'}>
            {INTERVALS.map((hours) => (
              <option key={hours} value={hours}>
                {tr
                  ? (hours < 24 ? `${hours} saatte bir` : hours === 168 ? 'haftada bir' : hours === 72 ? '3 günde bir' : `${hours / 24} günde bir`)
                  : (hours < 24 ? `every ${hours}h` : hours === 168 ? 'every week' : `every ${hours / 24}d`)}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="button block" onClick={() => void add()} disabled={!name.trim()}>{tr ? 'Takip et' : 'Track'}</button>
        {status && <p className="hint" role="status">{status}</p>}
        {error && <p className="error">{error}</p>}
      </section>

      {!watches.length ? (
        <div className="empty empty-bag"><Bag mood="sleep" size={48} />{tr ? 'Henüz takip edilen ürün yok.' : 'No tracked products yet.'}</div>
      ) : (
        <div className="card list">
          {watches.map((watch) => {
            const { lowest, change } = detail(watch);
            const locale = tr ? 'tr-TR' : 'en-GB';
            return (
              <div className="watch-row" key={watch.id}>
                <div className="grow stack" style={{ gap: 4 }}>
                  <span className="title">{watch.name}</span>
                  <span className="sub">
                    {watch.lastPrice !== null ? `${watch.lastPrice} ${watch.currency}` : (tr ? 'henüz fiyat yok' : 'no price yet')}
                    {' · '}
                    {watch.url
                      ? <ShopLink url={watch.url}>{watch.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}</ShopLink>
                      : (tr ? 'tüm pazar' : 'whole market')}
                    {change !== 0 && <b className={change > 0 ? 'price-down' : 'price-up'}> {change > 0 ? '▼' : '▲'} {Math.abs(change)}%</b>}
                  </span>
                  {lowest && watch.lastPrice !== null && lowest.price < watch.lastPrice && (
                    <span className="faint">{tr ? '90 günün en düşüğü' : 'Lowest in 90 days'}: {lowest.price} {watch.currency}</span>
                  )}
                  {watch.lastError && <span className="error" role="status">{watch.lastError}</span>}
                  <span className="faint">
                    {watch.lastObservedAt ? `${tr ? 'Son kontrol' : 'Checked'}: ${new Date(watch.lastObservedAt).toLocaleString(locale)} · ` : ''}
                    {watch.paused ? (tr ? 'duraklatıldı' : 'paused') : `${tr ? 'Sonraki' : 'Next'}: ${new Date(watch.nextCheckAt).toLocaleString(locale)}`}
                  </span>
                </div>
                <div className="watch-actions">
                  <button type="button" className="button ghost small" onClick={() => void updateWatch(watch.id, { paused: !watch.paused }).then(setWatches)}>
                    {watch.paused ? (tr ? 'Sürdür' : 'Resume') : (tr ? 'Duraklat' : 'Pause')}
                  </button>
                  <button type="button" className="button ghost small" onClick={() => void removeWatch(watch.id).then(setWatches)}>
                    {tr ? 'Sil' : 'Delete'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <AffiliateNote urls={watches.flatMap((watch) => (watch.url ? [watch.url] : []))} tr={tr} />
    </main>
  );
}
