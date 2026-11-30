/**
 * How much weight a page carries, and whether a claim rests on enough of it.
 *
 * The ordering in `sourceRank.ts` decides what to read first; this decides what
 * Kriko may state as established. A regulator's recall notice and an established
 * outlet are strong evidence for a safety claim; a forum thread or a shop page is
 * not, however often it repeats the same sentence. Content-farm pages are marked
 * weak so a confident template cannot pass as reporting.
 *
 * Pure text in, tiers out: no React, no providers, so the offline suite runs it
 * under plain Node.
 */

import { isHostUnder, sourceKind } from './sourceRank';
import { citedSourceNumbers } from './citations';

export type CredibilityTier = 'official' | 'press' | 'community' | 'commercial' | 'weak' | 'unknown';

export type ClaimSeverity = 'high' | 'medium' | 'low';

export interface CredibilityReading {
  tier: CredibilityTier;
  /** Why it landed there, for a tooltip, a log line or a test. */
  reasons: string[];
}

/**
 * Regulators, recall databases and standards bodies. Manufacturers are left out
 * on purpose: their documentation is authoritative for specifications, but a
 * safety claim about their own product is not independent evidence.
 */
const OFFICIAL_DOMAINS = [
  'cpsc.gov', 'fda.gov', 'nhtsa.gov', 'recalls.gov', 'ftc.gov', 'saferproducts.gov',
  'recalleurope.com', 'safetygate.eu',
  'bam.de', 'iso.org', 'iec.ch', 'astm.org', 'cen.eu', 'tse.org.tr',
];

/**
 * Established outlets, review organisations and reference sites. `ifixit` is a
 * forum domain in `sourceRank.ts`; here its teardowns count as published work.
 */
const PRESS_DOMAINS = [
  'rtings.com', 'ifixit.com', 'consumerreports.org', 'which.co.uk',
  'theverge.com', 'wired.com', 'cnet.com', 'tomsguide.com', 'techradar.com',
  'trustedreviews.com', 'engadget.com', 'arstechnica.com',
  'nytimes.com', 'bbc.com', 'bbc.co.uk', 'theguardian.com', 'reuters.com',
  'apnews.com', 'wsj.com', 'ft.com',
  'hurriyet.com.tr', 'milliyet.com.tr', 'webtekno.com', 'chip.com.tr', 'log.com.tr',
];

/** Phrases that mark machine-written filler rather than reporting. */
const SPAM_PATTERNS: readonly { pattern: RegExp; reason: string }[] = [
  { pattern: /\bas an? (?:ai|artificial intelligence)(?: language)? model\b/i, reason: 'says it is an AI' },
  { pattern: /\bas an ai\b/i, reason: 'speaks as an AI' },
  { pattern: /\bin this (?:article|post|guide),? (?:we|i)(?:'|’)?(?:ll| will)\b/i, reason: 'article template opening' },
  { pattern: /\bdelve into\b/i, reason: 'template phrasing' },
  { pattern: /\b(?:let(?:'|’)s )?dive (?:in|into)\b/i, reason: 'template phrasing' },
  { pattern: /\bunlock(?:ing)? the (?:secrets|power)\b/i, reason: 'marketing filler' },
  { pattern: /\bgame[- ]?changer\b/i, reason: 'marketing filler' },
  { pattern: /\bin today(?:'|’)s fast[- ]paced world\b/i, reason: 'article template opening' },
  { pattern: /\bbu yazıda\b[^\n]{0,80}\b(?:ele alacağız|bakacağız|inceleyeceğiz)\b/i, reason: 'article template opening' },
  { pattern: /\bmerak edilen(?:ler)?\b/i, reason: 'SEO filler' },
];

const BYLINE = /(?:^|\n)\s*(?:by|written by|author|yazan|yazar)\b\s*[:—–-]?\s*[\p{L}]/iu;
const DATE = new RegExp(
  [
    /\b(?:19|20)\d{2}-\d{2}-\d{2}\b/.source,
    /\b\d{1,2}[./]\d{1,2}[./](?:19|20)?\d{2}\b/.source,
    /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+(?:19|20)\d{2}/i.source,
    /\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(?:19|20)\d{2}/i.source,
    /\b\d{1,2}\s+(?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)\s+(?:19|20)\d{2}/i.source,
    /\b(?:updated|last updated|güncellendi)\b/i.source,
  ].join('|'),
  'iu',
);
const REFERENCES = /(?:^|\n)\s*#{0,3}\s*(?:references|sources|bibliography|further reading|kaynakça|kaynaklar)\b/i;
const ABOUT = /\babout (?:us|the author|me)\b/i;
const CONTACT = /\bcontact\b/i;
const FAQ_HEADING = /(?:frequently asked questions|sıkça sorulan sorular|\bsss\b|^#{1,6}\s*faq\b)/im;
const BUY_LINK = /\[[^\]]*(?:buy now|add to cart|satın al|sepete ekle)[^\]]*\]|\b(?:buy now|add to cart|satın al|sepete ekle)\b/gi;
const QUESTION_LINE = /(?:^|\n)\s*(?:#{1,6}\s*)?[^\n?]{5,90}\?\s*(?=\n|$)/g;

const HIGH_SEVERITY_EN = [
  'recall', 'recalled', 'recalls', 'safety', 'unsafe', 'safety hazard', 'dangerous', 'danger',
  'hazard', 'hazardous', 'fire hazard', 'catch fire', 'catches fire', 'caught fire', 'on fire',
  'meltdown', 'electric shock', 'electrocution', 'electrocuted', 'burn injury', 'burns',
  'injury', 'injured', 'death', 'died', 'fatal', 'lawsuit', 'class action', 'sued', 'illegal',
  'banned', 'fraud', 'scam', 'counterfeit', 'carcinogen', 'cancer', 'toxic', 'lead poisoning',
  'exploded', 'explosion',
];

/** Turkish stems, folded to plain letters so an inflected form still matches. */
const HIGH_SEVERITY_TR = [
  'geri cagirma', 'guvenlik', 'tehlikeli', 'tehlike', 'yangin', 'yangina', 'yanma',
  'yaralanma', 'olum', 'dava', 'yasal', 'yasak', 'dolandiricilik', 'sahte', 'patlama',
  'elektrik carpmasi',
];

const MEDIUM_SEVERITY = [
  'warranty', 'garanti', 'price', 'fiyat', 'reliability', 'dayaniklilik', 'performance',
  'performans', 'battery life', 'pil omru',
];

const TURKISH_FOLD: Readonly<Record<string, string>> = {
  'ı': 'i', 'ş': 's', 'ç': 'c', 'ğ': 'g', 'ö': 'o', 'ü': 'u', '̇': '', 'â': 'a', 'î': 'i',
};

function fold(text: string): string {
  return text.replace(/[ışçğöü̇âî]/g, (char) => TURKISH_FOLD[char] ?? char);
}

const WORD_START = '(?:^|[^\\p{L}\\p{N}])';
const WORD_END = '(?![\\p{L}\\p{N}])';

function wordPattern(words: readonly string[]): RegExp {
  return new RegExp(
    words.map((word) => `${WORD_START}${word.split(' ').join('\\s+')}${WORD_END}`).join('|'),
    'u',
  );
}

const HIGH_SEVERITY_PATTERN = wordPattern(HIGH_SEVERITY_EN);
const HIGH_SEVERITY_TR_PATTERN = wordPattern(HIGH_SEVERITY_TR);
const MEDIUM_SEVERITY_PATTERN = wordPattern(MEDIUM_SEVERITY);

/** The host, lowercased and without a trailing dot; empty when unreadable. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/\.$/, '').toLowerCase();
  } catch {
    return '';
  }
}

/** cpsc.gov, www.gov.tr, gov.uk: the `gov` label is the second or last one. */
function isGovernment(host: string): boolean {
  return /(?:^|\.)gov(?:\.[a-z]{2})?$/.test(host);
}

function isEuropa(host: string): boolean {
  return isHostUnder(host, 'europa.eu');
}

interface PageSignals {
  byline: boolean;
  date: boolean;
  references: boolean;
  about: boolean;
  faq: boolean;
  questions: number;
  spam: string[];
  buyLinks: number;
  short: boolean;
}

/** What a page's own text says about how it was made. */
function readSignals(pageText: string): PageSignals {
  return {
    byline: BYLINE.test(pageText),
    date: DATE.test(pageText),
    references: REFERENCES.test(pageText),
    about: ABOUT.test(pageText) && CONTACT.test(pageText),
    faq: FAQ_HEADING.test(pageText),
    questions: (pageText.match(QUESTION_LINE) ?? []).length,
    spam: SPAM_PATTERNS.filter((entry) => entry.pattern.test(pageText)).map((entry) => entry.reason),
    buyLinks: (pageText.match(BUY_LINK) ?? []).length,
    short: pageText.trim().length < 600,
  };
}

/**
 * Whether the page reads as a content farm: an AI admission, several template
 * tics, a mass FAQ with nothing else, or an anonymous page that only pushes a
 * cart button. `soft` holds the one signal that is not proof on its own — a
 * short anonymous page — so it can weaken an unknown site without overriding a
 * regulator's own notice, which is often short.
 */
function looksLikeFarm(signals: PageSignals): { hard: string[]; soft: string[] } {
  const hard: string[] = [];
  const soft: string[] = [];
  const anonymous = !signals.byline && !signals.date;
  if (signals.spam.length >= 2) hard.push(...signals.spam);
  else if (signals.spam.length === 1 && anonymous) hard.push(...signals.spam);
  if (signals.faq && signals.questions >= 5 && anonymous) hard.push('mass FAQ, no author or date');
  if (signals.buyLinks >= 3 && anonymous) hard.push('only calls to buy, no author or date');
  if (anonymous && signals.short && !signals.references && !signals.about) {
    soft.push('short anonymous page with no references');
  }
  return { hard, soft };
}

/** The tier the host alone earns, before any page text is read. */
function domainTier(url: string, host: string): CredibilityReading {
  if (isGovernment(host)) return { tier: 'official', reasons: ['government domain'] };
  if (isEuropa(host)) return { tier: 'official', reasons: ['european union domain'] };
  if (OFFICIAL_DOMAINS.some((domain) => isHostUnder(host, domain))) {
    return { tier: 'official', reasons: ['regulator, recall database or standards body'] };
  }
  if (PRESS_DOMAINS.some((domain) => isHostUnder(host, domain))) {
    return { tier: 'press', reasons: ['established outlet or review organisation'] };
  }
  if (sourceKind(url) === 'community') {
    return { tier: 'community', reasons: ['forum, review site or owner reports'] };
  }
  if (sourceKind(url) === 'shop') return { tier: 'commercial', reasons: ['shop listing'] };
  return { tier: 'unknown', reasons: ['site is not on any known list'] };
}

/**
 * The tier of one page. The domain decides first; page text can only make a
 * page weaker, never promote an unknown site to press, because a byline is
 * cheap to type and a masthead is not.
 */
export function sourceCredibility(url: string, pageText?: string): CredibilityReading {
  const host = hostOf(url);
  if (!host) return { tier: 'unknown', reasons: ['unreadable address'] };

  const base = domainTier(url, host);
  if (!pageText) return base;

  const signals = readSignals(pageText);
  const farm = looksLikeFarm(signals);
  if (farm.hard.length) return { tier: 'weak', reasons: farm.hard };
  if (base.tier === 'unknown' && farm.soft.length) return { tier: 'weak', reasons: farm.soft };

  const reasons = [...base.reasons];
  if (signals.byline) reasons.push('has a byline');
  if (signals.date) reasons.push('has a date');
  if (signals.references) reasons.push('lists its references');
  if (signals.about) reasons.push('has an about and contact page');
  return { tier: base.tier, reasons };
}

export interface ClaimSupport {
  ok: boolean;
  tierMix: Record<CredibilityTier, number>;
  note: string;
}

function emptyMix(): Record<CredibilityTier, number> {
  return { official: 0, press: 0, community: 0, commercial: 0, weak: 0, unknown: 0 };
}

/**
 * Whether the sources cited for one claim are enough for its severity.
 *
 * High: an official or press source, or two independent community/unknown
 * sites. Two shop pages repeating a spec sheet do not corroborate a safety
 * claim, and one forum post cannot establish one.
 * Medium: any strong source, one community report, or two independent sites.
 * Low: any source at all, weak ones included, because a weak page can still
 * show its own listing or its own price.
 */
export function claimSupport(
  sources: readonly { url: string; pageText?: string }[],
  severity: ClaimSeverity,
): ClaimSupport {
  const tierMix = emptyMix();
  const corroboratingHosts = new Set<string>();
  for (const source of sources) {
    const reading = sourceCredibility(source.url, source.pageText);
    tierMix[reading.tier] += 1;
    if (reading.tier === 'community' || reading.tier === 'unknown') {
      const host = hostOf(source.url);
      if (host) corroboratingHosts.add(host);
    }
  }
  const strong = tierMix.official + tierMix.press > 0;
  const corroborated = corroboratingHosts.size >= 2;

  if (severity === 'high') {
    if (strong) return { ok: true, tierMix, note: 'Backed by an official or press source.' };
    if (corroborated) return { ok: true, tierMix, note: 'Backed by two independent sources.' };
    return {
      ok: false,
      tierMix,
      note: sources.length
        ? 'Only one community, shop or unverified page backs this claim.'
        : 'No source backs this claim.',
    };
  }
  if (severity === 'medium') {
    // A shop page is enough here: a listing establishes its own price and
    // availability, even though it says nothing about safety.
    const workable = tierMix.official + tierMix.press + tierMix.community + tierMix.commercial > 0;
    return {
      ok: workable,
      tierMix,
      note: workable ? 'Backed by at least one workable source.' : 'Only a weak page backs this claim.',
    };
  }
  return {
    ok: sources.length > 0,
    tierMix,
    note: sources.length ? 'Any source is enough for a low-severity claim.' : 'No source backs this claim.',
  };
}

/**
 * How strong a sentence is: safety, recall, legal and fraud claims are high;
 * money, warranty and durability claims are medium; the rest is low.
 */
export function claimSeverity(text: string): ClaimSeverity {
  const folded = fold(text.toLowerCase());
  if (HIGH_SEVERITY_PATTERN.test(folded) || HIGH_SEVERITY_TR_PATTERN.test(folded)) return 'high';
  if (MEDIUM_SEVERITY_PATTERN.test(folded)) return 'medium';
  return 'low';
}

/** A citation marker, `[2]`, `[1, 3]`, `[1–3]`, with the space before it. */
const CITATION_MARKERS = /\s*\[[0-9][0-9\s,–-]*\]/g;
const SENTENCE_BREAK = /(?<=[.!?])\s+/u;

/** The sentences of an answer that make a checkable claim, without headings. */
function claimSentences(answer: string): string[] {
  const out: string[] = [];
  for (const line of answer.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('|') || /^[-=]{3,}$/.test(trimmed)) continue;
    if (/^Options:/.test(trimmed)) continue;
    for (const sentence of trimmed.split(SENTENCE_BREAK)) {
      const clean = sentence.trim();
      if (clean.length >= 12) out.push(clean);
    }
  }
  return out;
}

export interface ClaimSource {
  n: number;
  url: string;
}

/**
 * The high-severity claims an answer makes that its own cited pages cannot
 * carry. Each entry is the sentence, shortened for a note under the answer.
 *
 * Cheap and offline: sentence split, a word list, and the same support rule the
 * prompt states. No model call, so this can run on a finished turn.
 */
export function unconfirmedHighSeverityClaims(
  answer: string,
  sources: readonly ClaimSource[],
  pageTexts?: ReadonlyMap<string, string>,
): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const sentence of claimSentences(answer)) {
    if (claimSeverity(sentence) !== 'high') continue;
    const numbers = citedSourceNumbers(sentence);
    const cited = sources
      .filter((source) => numbers.has(source.n))
      .map((source) => ({ url: source.url, pageText: pageTexts?.get(source.url) }));
    if (claimSupport(cited, 'high').ok) continue;
    const label = sentence.replace(CITATION_MARKERS, '').trim();
    const short = label.length > 140 ? `${label.slice(0, 137).trimEnd()}…` : label;
    if (seen.has(short)) continue;
    seen.add(short);
    found.push(short);
    if (found.length === 3) break;
  }
  return found;
}
