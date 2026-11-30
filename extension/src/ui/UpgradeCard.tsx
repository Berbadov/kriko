import { useState } from 'react';

import { signInWithGoogle, type StoredSession } from '../engine-bridge/session';
import type { Settings } from '../providers/types';
import { formatRenews, retryAfterUpgrade, type UpgradeState } from './upgrade';

const GOOGLE_CLIENT_ID = (import.meta.env.WXT_GOOGLE_CLIENT_ID as string | undefined) ?? '';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=app.kriko.mobile';

export function UpgradeCard(props: {
  state: UpgradeState;
  error: string;
  session: StoredSession | null;
  settings: Settings;
  onSession: (session: StoredSession) => void;
  onOpenSettings: () => void;
  onRetry: () => void;
}) {
  const tr = props.settings.language === 'tr';
  const [busy, setBusy] = useState(false);
  const [signedInNow, setSignedInNow] = useState(false);
  const [note, setNote] = useState('');
  const plan = props.session?.plan ?? 'free';
  const free = plan === 'free';
  const signedIn = (props.session?.signedInWith.length ?? 0) > 0;
  const planApplied = signedInNow && !free;
  const canRetry = signedInNow && retryAfterUpgrade(plan, props.session?.quota ?? null);

  const signIn = async () => {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      const session = await signInWithGoogle(props.settings, GOOGLE_CLIENT_ID);
      props.onSession(session);
      setSignedInNow(true);
    } catch (failure) {
      setNote(failure instanceof Error && failure.message ? failure.message : (tr ? 'Oturum açılamadı.' : 'Sign-in did not finish.'));
    } finally {
      setBusy(false);
    }
  };

  const allowance = tr ? (free ? 'ücretsiz kontrol hakkı' : 'kontrol hakkı') : (free ? 'free checks' : 'checks');
  const title = planApplied
    ? (tr ? 'Planın burada da geçer' : 'Your plan applies here')
    : (tr ? 'Kullanım sınırına ulaşıldı' : 'Usage limit reached');
  const body = planApplied
    ? (tr
        ? 'Telefon uygulamasında satın aldığın plan artık bu tarayıcıda da kullanılabilir.'
        : 'The plan you bought in the phone app now applies in this browser.')
    : props.state.kind === 'day'
      ? (tr
          ? `Bugünün ${allowance} bitti. Yarın yenilenir.`
          : `Today’s ${allowance} are used. More are available tomorrow.`)
      : (tr
          ? `Bu ayın ${allowance} bitti.${props.state.resets ? ` ${formatRenews(props.state.resets, 'tr')} tarihinde yenilenir.` : ''}`
          : `This month’s ${allowance} are used.${props.state.resets ? ` They renew on ${formatRenews(props.state.resets, 'en')}.` : ''}`);

  return (
    <section className="card upgrade-card" aria-label={title}>
      {props.error && <p className="error">{props.error}</p>}
      <div className="stack" style={{ gap: 4 }}>
        <b className="upgrade-title">{title}</b>
        <p className="hint">{body}</p>
      </div>
      <div className="stack" style={{ gap: 7 }}>
        {!planApplied && !signedIn && GOOGLE_CLIENT_ID && (
          <div className="stack" style={{ gap: 3 }}>
            <button type="button" className="button small" disabled={busy} onClick={() => void signIn()}>
              {busy ? (tr ? 'Oturum açılıyor…' : 'Signing in…') : (tr ? 'Google ile oturum aç' : 'Sign in with Google')}
            </button>
            <span className="hint">
              {tr
                ? 'Telefon uygulamasında satın aldığın Plus veya Pro, oturum açtığında burada da geçer.'
                : 'If you bought Plus or Pro in the phone app, signing in applies it here.'}
            </span>
          </div>
        )}
        {!planApplied && free && (
          <a className="button ghost small" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
            {tr ? 'Kriko Plus’ı uygulamadan al' : 'Get Kriko Plus in the app'}
          </a>
        )}
        {!planApplied && (
          <button type="button" className="button ghost small" onClick={props.onOpenSettings}>
            {tr ? 'Kendi anahtarını ya da yerel ajanı kullan (ücretsiz)' : 'Use your own key or a local agent (free)'}
          </button>
        )}
        {canRetry && (
          <button type="button" className="button small" onClick={props.onRetry}>
            {tr ? 'Tekrar dene' : 'Try again'}
          </button>
        )}
      </div>
      {note && <p className="hint" role="status">{note}</p>}
    </section>
  );
}
