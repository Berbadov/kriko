/**
 * What a typed question is asking for, read from its own words.
 *
 * The mode menu is a choice the reader can make, but most questions already
 * carry the shape of the turn: "what goes wrong with the XM5" is research,
 * "what replaces the A1 mini" is an alternative hunt, "the best vacuum under
 * 20,000 TL" is a find. This reads only strong signals, in English and
 * Turkish, ignoring case and diacritics, and leaves an ambiguous question on
 * the mode the reader chose.
 *
 * Research and alternatives are about a named product; asking that shape of
 * question about nothing in particular ("I have a problem with my order") is
 * not evidence that the reader wants a product investigated. So research only
 * wins when the question also names a product: a brand, a model code, a
 * product the catalog already knows, or "this"/"bu".
 *
 * Shops questions ("yetkili bayi", "near me", "where to buy") ask for a place,
 * not a product listing: they leave the shopping modes for the shops mode, which
 * always calls the retailer finder and answers with the map and place cards.
 *
 * Precedence is alternative > research > shops > find: a question that asks what
 * to buy *instead of* the XM5 is an alternative even though it also asks what to
 * buy, and a question about the XM5's faults is research before it is a find.
 * `switched` is false when the reading agrees with (or says nothing about) the
 * mode already chosen, and `reason` is the phrase that decided it, or ''.
 *
 * `resolveAskMode` is the same reading for the Auto mode: an explicit mode is
 * authoritative, and Auto turns these signals into the mode the turn runs in,
 * with the screenshot, the greeting and the follow-up as further evidence.
 */

import type { AskMode } from './modes';
import { FEATURE_SHOPS } from '../features';

export interface ModeIntent {
  mode: AskMode;
  switched: boolean;
  /** The folded phrase that carried the signal, for the inline note and for tests. */
  reason: string;
}

/**
 * Lowercase, and fold the Turkish letters onto their ASCII roots: without this
 * "SORUN", "sorun" and "sörun" would be three different words, and a Turkish
 * İ lowercases to a dotted i only under a Turkish locale.
 */
export function foldAskText(text: string): string {
  return text
    .replace(/[İI]/g, 'i')
    .replace(/ı/g, 'i')
    .toLocaleLowerCase('en')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** A phrase the question can use, and the word to report as its reason. */
type Signal = readonly [RegExp, string];

const RESEARCH: readonly Signal[] = [
  [/\bproblems?\b/, 'problem'],
  [/\bissues?\b/, 'issue'],
  [/\bfaults?\b/, 'fault'],
  [/\bwhat (?:could|can|would) go wrong\b/, 'what could go wrong'],
  [/\bwrong with\b/, 'wrong with'],
  [/\breliab(?:le|ility)\b/, 'reliable'],
  [/\bworth (?:it|buying|the money)\b/, 'worth it'],
  [/\bshould i buy\b/, 'should i buy'],
  [/\brecall\w*\b/, 'recall'],
  [/\bknown (?:problems?|issues?)\b/, 'known problems'],
  [/\bcomplaints?\b/, 'complaint'],
  [/\bdefects?\b/, 'defect'],
  [/\bdurab(?:le|ility)\b/, 'durability'],
  [/\bdownsides?\b/, 'downside'],
  [/\bcons\b/, 'cons'],
  [/\bfail(?:s|ed|ing|ures?)?\b/, 'fail'],
  [/\bbreaks?\b/, 'breaks'],
  [/\bbroken\b/, 'broken'],
  // Turkish. A suffix is allowed, except on "sorunsuz": flawless is the opposite.
  [/\bsorun(?!suz)\w*/, 'sorun'],
  [/\bariza\w*/, 'arıza'],
  [/\bkronik\b/, 'kronik'],
  [/\bsikayet\w*/, 'şikayet'],
  [/\bkusur\w*/, 'kusur'],
  [/\bhatali\b/, 'hatalı'],
  [/\bguvenilir\w*/, 'güvenilir'],
  [/\bsaglam\w*/, 'sağlam'],
  [/\balinir\b/, 'alınır'],
  [/\bdeger\b/, 'değer'],
  [/\bgeri cagir\w*/, 'geri çağırma'],
  [/\bdayanikl\w*/, 'dayanıklı'],
  [/\bbozuk\w*/, 'bozuk'],
  [/\bsikinti\w*/, 'sıkıntı'],
];

const ALTERNATIVE: readonly Signal[] = [
  [/\balternatives?\b/, 'alternative'],
  [/\binstead of\b/, 'instead of'],
  [/\bsimilar to\b/, 'similar to'],
  [/\breplacement for\b/, 'replacement for'],
  [/\bcompetitors?\b/, 'competitor'],
  [/\brivals?\b/, 'rival'],
  [/\bvs\.?\b/, 'vs'],
  [/\bversus\b/, 'versus'],
  [/\banother option\b/, 'another option'],
  [/\bother options\b/, 'other options'],
  [/\bcheaper than\b/, 'cheaper than'],
  [/\bbetter than\b/, 'better than'],
  [/\bcompare\b/, 'compare'],
  [/\bswitch(?:ing)? from\b/, 'switch from'],
  [/\bupgrade from\b/, 'upgrade from'],
  // Turkish.
  [/\b(?:m[ıi]|mu|mü) yoksa\b/, 'yoksa'],
  [/\byerine\b/, 'yerine'],
  [/\balternatif\w*/, 'alternatif'],
  [/\bbenzer\w*/, 'benzeri'],
  [/\bmuadil\w*/, 'muadili'],
  [/\braki[pb]\w*/, 'rakibi'],
  [/\bdaha ucuz\b/, 'daha ucuz'],
  [/\bdegistir\w*/, 'değiştir'],
];

const RETAIL: readonly Signal[] = [
  [/\byetkili bayi\w*/, 'yetkili bayi'],
  [/\bbayi\w*/, 'bayi'],
  // "servis" is the Turkish service point; English "service" alone is too broad.
  [/\bservis\w*/, 'servis'],
  [/\bservice (?:center|centre|point)\b/, 'service point'],
  [/\bnerede satiliyor\b/, 'nerede satılıyor'],
  [/\bnereden (?:alabilirim|alabiliriz|alinir)\b/, 'nereden alabilirim'],
  [/\byakinimda\b/, 'yakınımda'],
  [/\bnear me\b/, 'near me'],
  [/\bnearby\b/, 'nearby'],
  [/\bwhere (?:can i|to) buy\b/, 'where to buy'],
  [/\bbest place to buy\b/, 'best place to buy'],
  [/\bdealer\w*/, 'dealer'],
  [/\bstore near\b/, 'store near'],
  [/\bshops? near\b/, 'shops near'],
  [/\bnearest (?:shop|store|dealer)\b/, 'nearest shop'],
];

const FIND: readonly Signal[] = [
  // "the best way to clean it" is advice, not a product hunt.
  [/\bbest\b(?! (?:way|time|place|thing|part)\b)/, 'best'],
  [/\brecommend\w*/, 'recommend'],
  [/\bsuggest\w*/, 'suggest'],
  [/\blooking for\b/, 'looking for'],
  [/\bshopping for\b/, 'shopping for'],
  [/\bwhich\b[^.!?]{0,50}\bshould i (?:buy|get|choose|pick)\b/, 'which should i buy'],
  [/\bwhat should i buy\b/, 'what should i buy'],
  [/\bbudget\b/, 'budget'],
  [/\b(?:price|prices|fiyat\w*)\b/, 'fiyat'],
  [/\b(?:under|below|less than|up to)\b[^.!?]{0,15}\d/, 'under a price'],
  [/\bi need (?:a|an)\b/, 'i need a'],
  [/\bhelp me (?:find|choose|pick)\b/, 'help me find'],
  [/\bcheap(?:er|est)?\b/, 'cheap'],
  // Turkish.
  [/\ben iyi\b/, 'en iyi'],
  [/\boner\w*/, 'öner'],
  [/\btavsiye\w*/, 'tavsiye'],
  [/\bariyorum\b/, 'arıyorum'],
  [/\bhangi\b[^.!?]{0,50}\balmali\w*/, 'hangi almalıyım'],
  [/\bne alayim\b/, 'ne alayım'],
  [/\bne almali\w*/, 'ne almalıyım'],
  [/\bbutce\w*/, 'bütçe'],
  [/\balmak istiyorum\b/, 'almak istiyorum'],
  [/\bucuz\w*/, 'ucuz'],
  [/\b\d[\d.,]*\s*(?:tl|lira|try|eur|euro|usd|dolar|gbp)?\s*alti\w*/, 'altı'],
];

/** Brands readers name without a model code; a capitalised brand is the usual case, but a lowercase one still counts. */
const BRANDS = new Set([
  'sony', 'samsung', 'apple', 'xiaomi', 'huawei', 'philips', 'dyson', 'bosch', 'siemens',
  'lg', 'asus', 'acer', 'lenovo', 'dell', 'hp', 'canon', 'nikon', 'fujifilm', 'gopro',
  'anker', 'jbl', 'bose', 'sennheiser', 'logitech', 'razer', 'microsoft', 'google',
  'oneplus', 'oppo', 'realme', 'honor', 'roborock', 'dreame', 'ecovacs', 'bambu',
  'creality', 'prusa', 'nike', 'adidas', 'puma', 'new balance', 'arcelik', 'beko',
  'vestel', 'tefal', 'karaca', 'fakir', 'rowenta', 'miele', 'electrolux', 'delonghi',
  'nespresso', 'instant pot', 'ninja', 'corsair', 'keychron', 'kindle',
]);

/** Capitalised words that are never a product name. */
const NOT_A_NAME = new Set([
  'i', 'the', 'a', 'an', 'what', 'which', 'how', 'why', 'when', 'where', 'who', 'whose',
  'is', 'are', 'was', 'were', 'do', 'does', 'did', 'can', 'could', 'should', 'would',
  'will', 'tell', 'give', 'show', 'find', 'research', 'alternative', 'best', 'this',
  'that', 'these', 'those', 'my', 'our', 'your', 'for', 'with', 'about', 'hello', 'hi',
  'please', 'bu', 'ne', 'hangi', 'en', 've', 'ile', 'bir', 'icin', 'mi', 'mu', 'lutfen',
]);

/** "this"/"bu": the question points at the product already in front of the reader. */
const REFERENCE = /\b(?:this|that|these|those|bu|bunu|bunun|bunlari|bunlarin)\b/;

/** A model code: letters and digits in one word ("XM5", "S25", "A1", "WH-1000XM5"). */
function hasModelCode(folded: string): boolean {
  for (const token of folded.split(/[^\p{L}\p{N}-]+/u)) {
    if (token.length < 2 || !/\p{L}/u.test(token) || !/\d/.test(token)) continue;
    // "20000tl" is a price with its currency, not a model.
    if (/^\d+(?:tl|try|usd|eur|gbp|lira|dolar|euro)$/.test(token)) continue;
    return true;
  }
  return false;
}

/** A capitalised word past the first, or a known brand anywhere. */
function hasBrandName(raw: string, folded: string): boolean {
  for (const token of folded.split(/[^\p{L}\p{N}-]+/u)) {
    if (token && BRANDS.has(token)) return true;
  }
  const words = raw.match(/[\p{L}\p{N}][\p{L}\p{N}'’.&-]*/gu) ?? [];
  // A capital that only starts the sentence is not evidence by itself, but one
  // followed by a number names a model the brand list does not carry
  // ("Megane 4", "iPhone 16"). "Best 20000 TL" is a price, not a product.
  const opening = words[0] ?? '';
  if (opening.length >= 2 && /\p{Lu}/u.test(opening[0] ?? '') && !NOT_A_NAME.has(foldAskText(opening))
    && /^\d{1,4}$/.test(words[1] ?? '')) {
    return true;
  }
  for (let index = 1; index < words.length; index++) {
    const word = words[index];
    if (word.length < 2) continue;
    if (!/\p{Lu}/u.test(word[0] ?? '')) continue;
    if (NOT_A_NAME.has(foldAskText(word))) continue;
    return true;
  }
  return false;
}

/** Whether the question names something a product investigation could be about. */
export function namesProduct(raw: string, catalog: readonly string[] = []): boolean {
  const folded = foldAskText(raw);
  if (hasModelCode(folded) || hasBrandName(raw, folded)) return true;
  if (REFERENCE.test(folded)) return true;
  return catalog.some((name) => {
    const wanted = foldAskText(name).replace(/\s+/g, ' ').trim();
    return wanted.length >= 3 && folded.includes(wanted);
  });
}

function first(signals: readonly Signal[], folded: string): string {
  for (const [pattern, reason] of signals) {
    if (pattern.test(folded)) return reason;
  }
  return '';
}

/** The retailer phrase a question carries, or '' when it is not a shop question. */
export function retailerIntent(text: string): string {
  if (!FEATURE_SHOPS) return '';
  const folded = foldAskText(text).replace(/\s+/g, ' ').trim();
  return folded ? first(RETAIL, folded) : '';
}

/**
 * Read a question against the mode already chosen.
 *
 * Returns the mode to ask in, whether that is a change, and the signal that
 * decided it. With no strong signal the current mode is kept untouched.
 */
export function inferAskMode(text: string, current: AskMode, catalog: readonly string[] = []): ModeIntent {
  const folded = foldAskText(text).replace(/\s+/g, ' ').trim();
  if (!folded) return { mode: current, switched: false, reason: '' };

  const alternative = first(ALTERNATIVE, folded);
  if (alternative) return { mode: 'alternative', switched: current !== 'alternative', reason: alternative };

  const research = first(RESEARCH, folded);
  if (research && namesProduct(text, catalog)) return { mode: 'research', switched: current !== 'research', reason: research };

  const retail = FEATURE_SHOPS ? first(RETAIL, folded) : '';
  if (retail) return { mode: 'shops', switched: current !== 'shops', reason: retail };

  const find = first(FIND, folded);
  if (find) return { mode: 'find', switched: current !== 'find', reason: find };

  return { mode: current, switched: false, reason: '' };
}

/** A greeting or thanks: no product to shop for, so Auto answers it as conversation. */
const CHIT_CHAT = /^(?:hi|hello|hey|thanks|thank you|good morning|good evening|how are you|who are you|what can you do|selam|merhaba|tesekkurler|tesekkur ederim|gunaydin|iyi aksamlar|nasilsin|sen kimsin|neler yapabilirsin)\b/;

/** Whether the whole question is only a greeting, a thank-you or a question about the app. */
export function isChitChatQuestion(text: string): boolean {
  const folded = foldAskText(text).replace(/\s+/g, ' ').trim();
  return folded.length > 0 && folded.length <= 80 && CHIT_CHAT.test(folded);
}

/** What the turn knows besides the question when Auto has to choose a mode. */
export interface AskContext {
  /** Priors in the thread: a follow-up is about the answer already in front of the reader. */
  historyLength?: number;
  /** A screenshot was read for this turn: the product in it is the subject. */
  reading?: boolean;
  /** The products this phone remembers, so a catalog name counts as a named product. */
  catalog?: readonly string[];
}

/**
 * The mode a turn actually runs in.
 *
 * An explicit mode is authoritative and returned untouched. Auto reads the
 * question the way the composer used to, but instead of holding the reader's
 * choice it starts from Research: a product investigation is the answer that
 * invents least when the signals are weak. A screenshot and a greeting are
 * research, a follow-up that names no new product stays on research (it asks
 * about what is already on screen), and a question that names a product without
 * any shopping or finding signal is research too. Only a fresh question with
 * nothing to investigate — the app's default shopping job — is a Find.
 */
export function resolveAskMode(requested: AskMode, question: string, context: AskContext = {}): AskMode {
  if (requested !== 'auto') return requested;
  if (context.reading) return 'research';
  if (isChitChatQuestion(question)) return 'research';
  const catalog = context.catalog ?? [];
  const intent = inferAskMode(question, 'research', catalog);
  if (intent.switched) return intent.mode;
  if ((context.historyLength ?? 0) > 0 && !namesProduct(question, catalog)) return 'research';
  return namesProduct(question, catalog) ? 'research' : 'find';
}
