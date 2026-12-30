import { browser } from 'wxt/browser';

import { forgetHealth, hostedEndpoint, MAGNET_DEFAULT_URL, probe, type MagnetHealth } from '../magnet/client';

const ACCOUNT_KEY = 'kriko.magnet.account.v1';
const SIGNED_OUT_KEY = 'kriko.magnet.signed-out.v1';

export interface MagnetAccount {
  token: string;
  hostedUrl: string;
  at: number;
}

export async function loadMagnetAccount(): Promise<MagnetAccount | null> {
  const stored = (await browser.storage.local.get(ACCOUNT_KEY))[ACCOUNT_KEY];
  if (!stored || typeof stored !== 'object') return null;
  const raw = stored as Record<string, unknown>;
  if (typeof raw.token !== 'string' || !raw.token.trim()) return null;
  return {
    token: raw.token.trim(),
    hostedUrl: typeof raw.hostedUrl === 'string' ? raw.hostedUrl.trim() : '',
    at: typeof raw.at === 'number' ? raw.at : 0,
  };
}

export async function signInMagnetToken(token: string, hostedUrl: string): Promise<MagnetAccount> {
  const trimmed = token.trim();
  if (!trimmed) throw new Error('Enter a token first.');
  if (hostedUrl.trim() && !hostedEndpoint(hostedUrl)) throw new Error('The hosted Magnet address must be an https URL.');
  const account: MagnetAccount = { token: trimmed, hostedUrl: hostedUrl.trim(), at: Date.now() };
  await browser.storage.local.set({ [ACCOUNT_KEY]: account });
  await browser.storage.local.remove(SIGNED_OUT_KEY);
  forgetHealth();
  return account;
}

export async function signOutMagnet(): Promise<void> {
  await browser.storage.local.remove(ACCOUNT_KEY);
  await browser.storage.local.set({ [SIGNED_OUT_KEY]: true });
  forgetHealth();
}

/** A background round must not mint a new anonymous session right after the user signed out. */
export async function signedOut(): Promise<boolean> {
  return Boolean((await browser.storage.local.get(SIGNED_OUT_KEY))[SIGNED_OUT_KEY]);
}

export function connectionCheck(hostedUrl: string, token: string): Promise<MagnetHealth> {
  return probe(hostedUrl || MAGNET_DEFAULT_URL, hostedUrl ? token : '');
}
