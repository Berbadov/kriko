import { useEffect, useId, useState } from 'react';

import {
  connectionCheck,
  loadMagnetAccount,
  signInMagnetToken,
  signOutMagnet,
  type MagnetAccount,
} from '../account/magnet';
import { clearSession, loadSession } from '../engine-bridge/session';
import { hostedEndpoint, MAGNET_DEFAULT_URL, nonLoopbackPattern, probe } from '../magnet/client';
import { requestProviderOrigins } from '../providers/permissions';
import type { Settings } from '../providers/types';

function StatusChip(props: { label: string; on: boolean }) {
  return <span className={`chip${props.on ? ' is-on' : ''}`}>{props.label}</span>;
}

export function MagnetSettings(props: { settings: Settings; onSave: (patch: Partial<Settings>) => Promise<unknown> }) {
  const tr = props.settings.language === 'tr';
  const idPrefix = useId();
  const [account, setAccount] = useState<MagnetAccount | null>(null);
  const [device, setDevice] = useState<boolean | null>(null);
  const [deviceDetail, setDeviceDetail] = useState('');
  const [hostedUrl, setHostedUrl] = useState(props.settings.search.magnetUrl ?? '');
  const [token, setToken] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadMagnetAccount().then(setAccount).catch(() => setAccount(null));
    void probe(MAGNET_DEFAULT_URL).then((health) => {
      setDevice(health.ok);
      setDeviceDetail(health.ok ? '' : health.detail);
    });
  }, []);

  const test = async () => {
    setBusy(true);
    setStatus('');
    try {
      if (hostedUrl) await requestProviderOrigins({ ...props.settings, search: { ...props.settings.search, magnetUrl: hostedUrl } });
      const health = await connectionCheck(hostedUrl, token || account?.token || '');
      const label = health.ok ? (tr ? 'Bağlı' : 'Connected') : (tr ? 'Bağlantı yok' : 'No connection');
      setStatus(`${label}: ${health.detail}`);
    } finally {
      setBusy(false);
    }
  };

  const signIn = async () => {
    setStatus('');
    try {
      const pattern = hostedUrl ? nonLoopbackPattern(hostedUrl) : null;
      if (pattern) await requestProviderOrigins({ ...props.settings, search: { ...props.settings.search, magnetUrl: hostedUrl } });
      const next = await signInMagnetToken(token, hostedUrl);
      setAccount(next);
      setToken('');
      if (hostedUrl) await props.onSave({ search: { ...props.settings.search, magnetUrl: hostedUrl } });
      const health = await connectionCheck(hostedUrl, next.token);
      setStatus(health.ok
        ? (tr ? 'Giriş yapıldı' : 'Signed in')
        : `${tr ? 'Belirteç kaydedildi, Magnet yanıt vermedi' : 'Token saved, Magnet did not answer'}: ${health.detail}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : (tr ? 'Giriş başarısız.' : 'Sign-in failed.'));
    }
  };

  const signOut = async () => {
    await signOutMagnet();
    if (await loadSession()) await clearSession();
    setAccount(null);
    setStatus(tr ? 'Çıkış yapıldı' : 'Signed out');
  };

  const saveHosted = async () => {
    if (hostedUrl && !hostedEndpoint(hostedUrl)) {
      setStatus(tr ? 'Barındırılan adres https olmalı.' : 'A hosted address must use https.');
      return;
    }
    await props.onSave({ search: { ...props.settings.search, magnetUrl: hostedUrl } });
    setStatus(tr ? 'Kaydedildi' : 'Saved');
  };

  return (
    <section className="card stack magnet-settings">
      <div className="spread">
        <span className="label">Kriko Magnet</span>
        <div className="row wrap">
          <StatusChip
            label={`${tr ? 'Bu cihazda' : 'On this device'}: ${device === null ? '…' : device ? (tr ? 'çalışıyor' : 'running') : (tr ? 'çalışmıyor' : 'not running')}`}
            on={device === true}
          />
          <StatusChip
            label={`${tr ? 'Barındırılan' : 'Hosted'}: ${account ? (tr ? 'giriş yapıldı' : 'signed in') : (tr ? 'çıkış' : 'signed out')}`}
            on={Boolean(account)}
          />
        </div>
      </div>
      <span className="hint">
        {tr
          ? 'Hiçbiri zorunlu değil. Magnet bu cihazdaysa hesap gerekmez; hesap yalnızca isteğe bağlı.'
          : 'None of this is required. If Magnet runs on this device no account is needed; signing in is optional.'}
      </span>
      <div className="field">
        <span>{tr ? 'Bu cihazda başlat' : 'Start it on this device'}</span>
        <code className="setup-code">magnet serve</code>
        <span className="hint">
          {device === false && deviceDetail
            ? `${tr ? 'Yanıt yok' : 'Not answering'}: ${deviceDetail}`
            : (tr ? 'Yalnızca 127.0.0.1 / localhost üzerinde dinler.' : 'Listens on 127.0.0.1 / localhost only.')}
        </span>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-url`} className="label">{tr ? 'Barındırılan Magnet adresi (isteğe bağlı)' : 'Hosted Magnet address (optional)'}</label>
        <input
          id={`${idPrefix}-url`}
          className="input"
          value={hostedUrl}
          placeholder="https://magnet.example.com"
          onChange={(event) => setHostedUrl(event.target.value)}
          onBlur={() => void saveHosted()}
        />
        <div className="row">
          <button type="button" className="button ghost small" disabled={busy} onClick={() => void test()}>
            {busy ? '…' : (tr ? 'Bağlantıyı test et' : 'Test connection')}
          </button>
        </div>
        {status && <span className="hint" role="status">{status}</span>}
      </div>
      <details className="setup-details">
        <summary>{tr ? 'Giriş yap (isteğe bağlı)' : 'Sign in (optional)'}</summary>
        <div className="setup-guide">
          <span className="hint">
            {tr
              ? 'Yalnızca barındırılan bir Magnet erişim belirteci istiyorsa gerekir. Belirteç bu tarayıcıda kalır; günlüklere ve telemetriye yazılmaz.'
              : 'Only needed when a hosted Magnet asks for an access token. The token stays in this browser and is never written to logs or telemetry.'}
          </span>
          {account ? (
            <button type="button" className="button danger small" onClick={() => void signOut()}>
              {tr ? 'Çıkış yap' : 'Sign out'}
            </button>
          ) : (
            <>
              <label htmlFor={`${idPrefix}-token`} className="label">{tr ? 'Erişim belirteci' : 'Access token'}</label>
              <input
                id={`${idPrefix}-token`}
                className="input"
                type="password"
                autoComplete="off"
                value={token}
                placeholder={tr ? 'Erişim belirteci' : 'Access token'}
                onChange={(event) => setToken(event.target.value)}
              />
              <button type="button" className="button ghost small" disabled={!token.trim()} onClick={() => void signIn()}>
                {tr ? 'Belirteçle giriş yap' : 'Sign in with token'}
              </button>
            </>
          )}
        </div>
      </details>
      <label className="switch-row">
        <span className="switch-copy">
          <b>{tr ? 'Yerel Magnet sorgu günlüğü' : 'Local Magnet query log'}</b>
          <span>{tr ? 'Yalnızca bu cihazdaki Magnet için. Açılırsa sunucuya X-Kriko-Log: on gider.' : 'For the Magnet on this device only. When on, the server receives X-Kriko-Log: on.'}</span>
        </span>
        <span className="switch">
          <input
            type="checkbox"
            checked={Boolean(props.settings.search.magnetLog)}
            onChange={(event) => void props.onSave({ search: { ...props.settings.search, magnetLog: event.target.checked } })}
          />
          <span aria-hidden="true" />
        </span>
      </label>
    </section>
  );
}
