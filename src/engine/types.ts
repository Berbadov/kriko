/**
 * The vocabulary of one Kriko conversation.
 *
 * A thread is the message list the reader sees; a message is either their own
 * words (with the screenshot they shared) or one answer, with the searches it
 * ran and the pages it read kept beside it. Nothing here is derived from time:
 * the run engine reports real events, so a stopped turn says what it had when
 * it stopped instead of pretending to have finished.
 */

import { productReadingTitle } from './reading';
import type { AskMode } from './modes';
import type { ReasoningEffort } from './turnBudget';
import type { AnswerLanguage, SourceLanguage } from './researchLanguage';
import type { CurrencyChoice } from './currency';
import type { ResearchBudget } from './researchPreferences';
import type { PlaceFact } from './osmPlaces';
import type { PlacesResult } from './places';

/**
 * What a turn needs to reach its providers. Keys live in the phone's secure storage.
 *
 * Direct (BYOK): `mistral` is a Mistral API key and `linkup` a Linkup key for
 * search and page reading. Hosted: `gateway` is the Kriko server's origin and
 * `mistral` is the session token it issued. The server holds the provider keys
 * and every call goes through it.
 */
export interface ProviderKeys {
  mistral: string;
  linkup?: string;
  /** Own Google Maps key for Places and Geocoding (map places, shop photos). */
  googleMaps?: string;
  /** Own Yandex key for Geosearch and the Geocoder. */
  yandex?: string;
  gateway?: string;
}

export type AccessKind = 'none' | 'trial' | 'shared' | 'own' | 'hosted';

/** What the app may say about the keys it holds — never a key itself. */
export interface AccessState {
  kind: AccessKind;
  /** "Release test", or the words the friend used when they pasted the code. */
  label: string;
  /** Trial questions left; 0 for an access code or the reader's own keys. */
  left: number;
  /** The trial's own ceiling, from the baked bundle. */
  limit: number;
}

export type StepKind = 'search' | 'fetch' | 'note' | 'error';

/** One line of work, as it happened. */
export interface Step {
  id: string;
  kind: StepKind;
  text: string;
  at: number;
}

export type StepEventKind = 'search' | 'read' | 'think' | 'compare' | 'open' | 'error';

/**
 * One row of the live log under a running answer: what the turn did, in the
 * order it did it. A step is opened when it starts and closed when it ends, so
 * the view can breathe on the current one and leave the rest still. Its `id`
 * is the engine's step id, which is what a closing event names.
 */
export interface StepEvent {
  id: string;
  kind: StepEventKind;
  /** The verb's own object: the query, the host, the conclusion. */
  detail: string;
  startedAt: number;
  endedAt?: number;
  /** How many of the same step in a row this row stands for. */
  count?: number;
}

/** A page the turn actually saw. `n` is what a citation like [2] points at. */
export interface Source {
  n: number;
  url: string;
  title: string;
  host: string;
  productImageUrl?: string;
  productPrice?: string;
  productCard?: boolean;
  /** What the product page itself calls the product, when the page said. */
  productName?: string;
  /** False when the page says it is out of stock. Such a page is never a card. */
  productInStock?: boolean;
  /** A business an OpenStreetMap lookup returned; a `places` block draws it as a card. */
  place?: PlaceFact;
}

export interface VisualCandidate {
  name: string;
  confidence: 'high' | 'medium' | 'low';
  /** Visible design features supporting this provisional match. */
  reason: string;
}

/** What the vision pass observed in a shared product photo or screenshot. */
export interface Reading {
  brand: string;
  product: string;
  model: string;
  price: string;
  condition: string;
  /** The listing's own words: title, specs, seller claims. */
  detail: string;
  /** One honest sentence about what the image did not settle. */
  note: string;
  /** Optional source information for a visible product/review page. */
  site?: string;
  url?: string;
  visualDescription?: string;
  identityBasis?: 'text' | 'appearance' | 'mixed' | 'unknown';
  /** Search leads from appearance, never confirmed model codes. */
  visualCandidates?: VisualCandidate[];
}

export type ResearchMode = 'research' | 'site_reviews';

/** Optional, turn-scoped research controls; keys and account state stay separate. */
export interface ResearchPreferences {
  products: string[];
  sourceCount: number;
  includeIsolated: boolean;
  includeOneTimeIssues: boolean;
  sourceLanguage: SourceLanguage;
  answerLanguage: AnswerLanguage;
  /** See `researchPreferences.ts`; optional here so older callers still type-check. */
  budget?: ResearchBudget | null;
  includeUsed?: boolean;
  /** "auto" or a currency code. */
  currency?: CurrencyChoice;
}

export type Role = 'user' | 'assistant';

/** One named change the turn proposed in the app. The phone performs the ones
 *  its own screens have; a screen it does not have is named, never invented. */
export interface AppAction {
  id: string;
  kind: 'open' | string;
  status: 'proposed' | 'done' | 'failed' | string;
  title: string;
  detail: string;
  params?: Record<string, unknown>;
}

export interface Message {
  id: string;
  role: Role;
  text: string;
  /**
   * What the reader's bubble shows when `text` is an instruction for the model
   * (Compare, a deal check, a scan). Absent on messages typed by the reader and
   * on every message written before this existed; `visibleText.ts` recognises
   * those. An empty string hides the bubble, leaving the product card.
   */
  displayText?: string;
  /** Product or seller names kept beside that label. */
  displayChips?: string[];
  createdAt: number;
  /** Steps the turn ran, kept so a finished answer still shows its work. */
  steps?: Step[];
  /** The live log of the turn, kept so a reopened chat still shows its work. */
  stepEvents?: StepEvent[];
  sources?: Source[];
  /** Pages the turn read that the answer did not cite, kept behind a count. */
  uncitedSources?: Source[];
  /** Changes the turn proposed, drawn under the answer. */
  actions?: AppAction[];
  /** The reading a screenshot turn was asked about. */
  reading?: Reading;
  /** Shops a retailer turn found: drawn as the map card and place cards. */
  places?: PlacesResult;
  /** The picked image, shown in the user's bubble. */
  imageUri?: string;
  /** True while the turn is still running. */
  pending?: boolean;
  stopped?: boolean;
  /** Why the turn failed, in words the reader can act on. */
  error?: string;
  /**
   * The Kriko server's code for that failure (`checks_exhausted`…), or a client
   * code (`timeout`, `incomplete`) for a failure retrying can fix.
   */
  errorCode?: string;
  /** The answer rested on titles or snippets, not readable page text. */
  unverified?: boolean;
  /**
   * High-severity claims (safety, recall, legal, fraud) the answer made that its
   * cited pages cannot carry. The app draws them as "reported, not confirmed".
   */
  unconfirmedClaims?: string[];
  /** The mode the app inferred for this question, when it switched modes for the turn. */
  autoMode?: AskMode;
  /** The mode the reader had chosen before that switch, so the note can offer it back. */
  modeBefore?: AskMode;
  /** The mode Auto resolved to for this turn, shown as a quiet line under the question. */
  resolvedMode?: AskMode;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number; reasoningTokens?: number };
}

/** Who chose a chat's name: the app from its first turn, or the reader. */
export type ThreadTitleSource = 'auto' | 'user';

export interface Thread {
  id: string;
  title: string;
  /**
   * Absent on chats saved before names were made on the phone, which are all
   * automatic: the reader had no way to type one.
   */
  titleSource?: ThreadTitleSource;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
  /** The reader asked Kriko not to keep this check; it lives only this session. */
  unsaved?: boolean;
}

export type QueueJobStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled';

/** One product captured by the floating scanner, researched outside the open chat. */
export interface QueueJob {
  id: string;
  question: string;
  researchMode?: ResearchMode;
  reviewSite?: string;
  reading: Reading;
  imageUri?: string;
  /** The screenshot read's vision turn id; the job's research turn rides on its check. */
  parentTurn?: string;
  status: QueueJobStatus;
  text: string;
  sources: Source[];
  steps: Step[];
  error?: string;
  threadId?: string;
  answerId?: string;
  createdAt: number;
  updatedAt: number;
}

/** Remove the scan records that would otherwise rebuild explicitly deleted chats. */
export function withoutScanThreads(jobs: QueueJob[], threadIds: ReadonlySet<string>): QueueJob[] {
  return jobs.filter((job) => !job.threadId || !threadIds.has(job.threadId));
}

/** Rebuild the chat-side result from the durable scan record after a process death. */
export function restoreScanThreads(threads: Thread[], jobs: QueueJob[]): Thread[] {
  const restored = [...threads];
  const now = Date.now();
  const finiteTime = (value: number, fallback: number) =>
    Number.isFinite(value) && value > 0 ? value : fallback;

  for (const job of jobs) {
    if (!job.threadId) continue;
    const createdAt = finiteTime(job.createdAt, now);
    const updatedAt = Math.max(createdAt, finiteTime(job.updatedAt, createdAt));
    const threadIndex = restored.findIndex((thread) => thread.id === job.threadId);
    if (threadIndex < 0) {
      const title = productReadingTitle(job.reading, true).slice(0, 64) || 'Product scan';
      restored.unshift({
        id: job.threadId,
        title,
        titleSource: 'auto',
        createdAt,
        updatedAt,
        messages: [
          {
            id: `${job.id}-user`,
            role: 'user',
            text: job.question,
            createdAt,
            reading: job.reading,
            imageUri: job.imageUri,
          },
          {
            id: job.answerId || `${job.id}-answer`,
            role: 'assistant',
            text: job.text || '',
            createdAt: createdAt + 1,
            steps: job.steps ?? [],
            sources: job.sources ?? [],
            pending: job.status === 'queued' || job.status === 'running',
            error: job.status === 'error' ? job.error : undefined,
            stopped: job.status === 'cancelled',
          },
        ],
      });
      continue;
    }

    const thread = restored[threadIndex];
    const answerIndex = thread.messages.findIndex((message) => message.id === job.answerId);
    const fallbackAnswerIndex = answerIndex < 0
      ? [...thread.messages].map((message) => message.role).lastIndexOf('assistant')
      : answerIndex;
    if (fallbackAnswerIndex >= 0) {
      const messages = [...thread.messages];
      const answer = messages[fallbackAnswerIndex];
      messages[fallbackAnswerIndex] = {
        ...answer,
        text: job.text || answer.text,
        steps: job.steps?.length ? job.steps : answer.steps,
        sources: job.sources?.length ? job.sources : answer.sources,
        pending: job.status === 'queued' || job.status === 'running',
        error: job.status === 'error' ? job.error || answer.error : answer.error,
        stopped: job.status === 'cancelled' || answer.stopped,
      };
      restored[threadIndex] = {
        ...thread,
        updatedAt: Math.max(finiteTime(thread.updatedAt, createdAt), updatedAt),
        messages,
      };
    }
  }
  return restored.sort((a, b) => finiteTime(b.updatedAt, 0) - finiteTime(a.updatedAt, 0));
}

/** What a finished turn hands back to the store. */
export interface TurnResult {
  text: string;
  steps: Step[];
  sources: Source[];
  /** Pages that were read but not cited; not drawn as sources. */
  uncitedSources?: Source[];
  actions: AppAction[];
  searches: number;
  reads: number;
  unverified: boolean;
  stopped: boolean;
  error: string;
  /** High-severity claims the cited sources cannot carry; see `sourceCredibility.ts`. */
  unconfirmedClaims?: string[];
  /** The Kriko server's error code, or a client code (`timeout`, `incomplete`) the card can retry. */
  errorCode?: string;
  /** `reasoningTokens` is the thinking share of `completionTokens`, not extra tokens. */
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number; reasoningTokens?: number };
  /** The thinking budget the turn planned: tool rounds vs the final synthesis. */
  effort?: { tool: ReasoningEffort; synthesis: ReasoningEffort };
  /** The mode Auto resolved to; absent on an explicit mode. */
  resolvedMode?: AskMode;
  /** Which path answered: the quick model or full research. */
  route?: 'quick' | 'research';
  /** A quick attempt that moved on to research. */
  escalated?: boolean;
  /** Shops a retailer turn found, carried to the message like `sources`. */
  places?: PlacesResult;
}
