/**
 * How the agent searches when the first lookup did not settle the question.
 *
 * A local-business question ("Castrol yetkili bayii sakarya erenler") is not
 * answered by a corporate list: it needs the specific business, with an
 * address and a phone. These helpers detect that shape, suggest the
 * reformulations a person would type, and tell the loop when the evidence is
 * still too thin to stop.
 */

import type { ResearchLanguageCode } from './researchLanguage';

/** Lowercase, with the Turkish letters folded to ASCII, for matching only. */
export function foldText(text: string): string {
  return text
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u');
}

const PROVINCES = [
  'adana', 'adiyaman', 'afyon', 'afyonkarahisar', 'agri', 'aksaray', 'amasya', 'ankara', 'antalya', 'ardahan', 'artvin', 'aydin',
  'balikesir', 'bartin', 'batman', 'bayburt', 'bilecik', 'bingol', 'bitlis', 'bolu', 'burdur', 'bursa', 'canakkale', 'cankiri',
  'corum', 'denizli', 'diyarbakir', 'duzce', 'edirne', 'elazig', 'erzincan', 'erzurum', 'eskisehir', 'gaziantep', 'giresun',
  'gumushane', 'hakkari', 'hatay', 'igdir', 'isparta', 'istanbul', 'izmir', 'kahramanmaras', 'karabuk', 'karaman', 'kars',
  'kastamonu', 'kayseri', 'kilis', 'kirikkale', 'kirklareli', 'kirsehir', 'kocaeli', 'konya', 'kutahya', 'malatya', 'manisa',
  'mardin', 'mersin', 'mugla', 'mus', 'nevsehir', 'nigde', 'ordu', 'osmaniye', 'rize', 'sakarya', 'samsun', 'sanliurfa', 'siirt',
  'sinop', 'sirnak', 'sivas', 'tekirdag', 'tokat', 'trabzon', 'tunceli', 'usak', 'van', 'yalova', 'yozgat', 'zonguldak',
  'kadikoy', 'besiktas', 'sisli', 'uskudar', 'atasehir', 'maltepe', 'kartal', 'pendik', 'umraniye', 'bakirkoy', 'fatih',
  'beyoglu', 'sariyer', 'esenyurt', 'beylikduzu', 'cankaya', 'kecioren', 'yenimahalle', 'mamak', 'etimesgut', 'sincan',
  'karsiyaka', 'bornova', 'konak', 'buca', 'bayrakli', 'nilufer', 'osmangazi', 'muratpasa', 'kepez', 'melikgazi',
  'adapazari', 'serdivan', 'erenler', 'izmit', 'gebze',
];

const PLACE_WORDS = new RegExp(`(?:^|[^a-z])(?:${PROVINCES.join('|')})(?=[^a-z]|$)`);

/** Words that, alone, mean "a physical business near a place". */
const STRONG_LOCAL = /(?:^|[^a-z])(?:yetkili|bayi\w*|sube\w*|magaza\w*|yakin\w*|yakinda\w*|calisma\s+saatleri|acik\s+mi|dealer\w*|authori[sz]ed|near\s+me|nearby|store\s+locator|opening\s+hours|open\s+now|showroom\w*|branch(?:es)?)(?=[^a-z]|$)/;
/** Words that mean a local business only beside a place name. */
const WEAK_LOCAL = /(?:^|[^a-z])(?:servis\w*|tamir\w*|tamirci\w*|usta\w*|lastikci\w*|service|services|repair|shop|store|garage|workshop|center|centre|istasyon\w*|benzinlik\w*|akaryakit\w*|petrol\w*|eczane\w*|hastane\w*|klinik\w*|restoran\w*|restaurant\w*|lokanta\w*|kafe\w*|cafe\w*|berber\w*|kuafor\w*|banka\w*|atm\w*|otel\w*|hotel\w*|market\w*|firin\w*|pastane\w*|pharmac\w*|hospital\w*|clinic\w*|gas\s+station\w*|fuel|barber\w*|bakery|supermarket\w*)(?=[^a-z]|$)/;

/** True when the question is about a physical business, shop or service point. */
export function localBusinessIntent(question: string): boolean {
  const text = foldText(question);
  if (!text.trim()) return false;
  if (STRONG_LOCAL.test(text)) return true;
  return WEAK_LOCAL.test(text) && PLACE_WORDS.test(text);
}

const FILLER = new Set([
  'yetkili', 'yetkili', 'bayi', 'bayii', 'bayisi', 'bayileri', 'servis', 'servisi', 'servisleri', 'sube', 'subesi', 'magaza',
  'magazasi', 'yakin', 'yakinda', 'yakinimda', 'nerede', 'var', 'mi', 'mu', 'in', 'the', 'a', 'an', 'near', 'me', 'nearby',
  'where', 'is', 'are', 'find', 'authorized', 'authorised', 'dealer', 'dealers', 'service', 'center', 'centre', 'store',
  'shop', 'for', 'of', 'to', 'and', 've', 'bir', 'bul', 'bana', 'ile', 'icin',
]);

/** The brand and place words left once the "dealer/service" words are removed. */
export function localCore(question: string): string {
  return question
    .replace(/[?!.,;:()"“”]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !FILLER.has(foldText(word)))
    .join(' ')
    .trim();
}

/**
 * Queries a person would try, in the question's language. The model gets them
 * as starting points; it should still adapt them to the brand and the place.
 */
export function localQueryHints(question: string, language: ResearchLanguageCode): string[] {
  const core = localCore(question);
  if (!core) return [];
  return language === 'tr'
    ? [`${core} servis adres telefon`, `${core} yetkili servis`, `${core} çalışma saatleri yorumlar`]
    : [`${core} service center address phone`, `${core} authorized dealer`, `${core} opening hours reviews`];
}

const PHONE = /(?:\+?90[\s.-]?)?\(?0?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b|\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/;

/** True when the text carries a phone number: a local business was actually named. */
export function hasContactEvidence(text: string): boolean {
  return PHONE.test(text) || /\b(?:tel|telefon|phone|gsm)\b[^\n]{0,24}\d{3}/i.test(text);
}

/**
 * How many distinct searches the turn owes before it may answer. A normal
 * question owes two; a local-business one owes three, since the first query
 * usually lands on a corporate list. Never more than the retrievals left to
 * spend, and never more than the model can use.
 */
export function searchFloor(budgetCalls: number, local: boolean): number {
  return Math.max(0, Math.min(budgetCalls, local ? 3 : 2));
}

export interface EvidenceState {
  searches: number;
  floor: number;
  callsLeft: number;
  local: boolean;
  /** A page already named a business with contact details. */
  contactFound: boolean;
}

/** True when the loop must send the model back to search instead of answering. */
export function evidenceTooThin(state: EvidenceState): boolean {
  if (state.callsLeft <= 0) return false;
  const owed = state.local && state.contactFound ? Math.min(state.floor, 2) : state.floor;
  return state.searches < owed;
}

/** The instruction sent when the model tries to answer on thin evidence. */
export function evidenceNudge(question: string, language: ResearchLanguageCode, local: boolean, tried: string[]): string {
  const base =
    'The evidence is still thin: do not answer yet. Run one more search with a different query, not a repeat of an earlier one. ' +
    'Rephrase the way a person would type it, with the concrete words of the thing itself and the place.';
  if (!local) {
    return `${base} Earlier queries: ${tried.map((query) => `"${query}"`).join(', ') || 'none'}.`;
  }
  const hints = localQueryHints(question, language);
  return `${base} This is a local-business question: the reader wants a specific business with its address and phone, not a corporate dealer list. ` +
    `Search for the business itself with the local words and the place name, for example: ${hints.map((hint) => `"${hint}"`).join(', ')}. ` +
    `Earlier queries: ${tried.map((query) => `"${query}"`).join(', ') || 'none'}.`;
}
