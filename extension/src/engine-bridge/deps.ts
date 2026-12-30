import {
  completeModel,
  fetchPage,
  fetchRoute,
  newTurnId,
  searchRoute,
  searchWeb,
  type Completion,
  type ModelRequest,
  type RouteKind,
  type TurnDependencies,
} from '@engine/providers';
import type { ProviderKeys } from '@engine/types';

import type { MagnetAccount } from '../account/magnet';
import { completeFor } from '../providers';
import { isLocalProvider, type Settings } from '../providers/types';
import type { SourceRule } from '../sources/model';
import { retrievalDependencies } from './retrieval';
import type { StoredSession } from './session';

export { searchAccess } from './retrieval';

export function buildKeys(settings: Settings, session: StoredSession | null): ProviderKeys {
  if (settings.route === 'kriko') {
    if (!session) return { mistral: '', gateway: settings.gateway };
    return { gateway: settings.gateway, mistral: session.token };
  }
  if (settings.route === 'chrome') return { mistral: 'chrome-ai' };
  if (settings.route !== 'own') return { mistral: 'kriko-turn' };
  if (settings.own.provider === 'mistral') return { mistral: settings.own.apiKey };
  return { mistral: isLocalProvider(settings.own.provider) ? 'local' : '' };
}

export function turnDependencies(
  settings: Settings,
  session: StoredSession | null,
  kind: RouteKind = 'research',
  rules: readonly SourceRule[] = [],
  account: MagnetAccount | null = null,
): Partial<TurnDependencies> & { turn: string } {
  const retrieval = retrievalDependencies(settings, session, kind, rules, account);
  const modelComplete = (request: ModelRequest): Promise<Completion> => {
    try {
      return settings.route === 'kriko' ? completeModel(request) : completeFor(settings)(request);
    } catch (error) {
      return Promise.reject(error);
    }
  };
  return {
    turn: retrieval.turn,
    complete: modelComplete,
    search: retrieval.search,
    fetch: retrieval.fetch,
  };
}

export async function gatewaySearch(
  query: string,
  count: number,
  settings: Settings,
  session: StoredSession,
  kind: RouteKind = 'research',
) {
  const turn = newTurnId();
  return searchWeb(query, count, searchRoute({ gateway: settings.gateway, mistral: session.token }, turn, kind));
}

export async function gatewayFetch(
  url: string,
  settings: Settings,
  session: StoredSession,
  kind: RouteKind = 'research',
) {
  const turn = newTurnId();
  return fetchPage(url, fetchRoute({ gateway: settings.gateway, mistral: session.token }, turn, kind));
}
