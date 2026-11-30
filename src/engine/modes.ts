/**
 * What the reader is asking the agent to do, chosen at the composer.
 *
 * Four shapes of work, not four tones: finding a product, replacing one,
 * investigating one, and finding a shop for one. The mode is a brief appended
 * to the turn's prompt, so the agent knows which of those it is answering
 * before it searches — the difference between "show me options" and "tell me
 * what is wrong with this one" is not something a question alone reliably
 * carries.
 *
 * Auto is not a fifth brief: it is the reader letting the question and the
 * conversation choose one of the four, which `modeIntent.resolveAskMode` does
 * before the turn is built. Its brief is therefore empty.
 */

export type AskMode = 'auto' | 'find' | 'alternative' | 'research' | 'shops';

export const ASK_MODES: readonly AskMode[] = ['auto', 'find', 'alternative', 'research', 'shops'];

/** The label on the composer's slider. */
export const ASK_MODE_LABEL: Record<AskMode, string> = {
  auto: 'Auto',
  find: 'Find',
  alternative: 'Alternative',
  research: 'Research',
  shops: 'Shops',
};

/**
 * What each mode asks for. Kept in one place so the composer, the queue and any
 * later caller cannot drift into three slightly different instructions.
 *
 * The four modes are four different jobs, not four lengths of one answer:
 * Find ends on products to buy, Alternative ends on other products to buy
 * instead of a named one, Research ends on what is known and never turns
 * into a shopping list, and Shops ends on physical places near the reader.
 */
export const ASK_MODE_BRIEF: Record<AskMode, string> = {
  auto: '',
  find:
    'Find mode. If the question asks for a dealer, service point, shop or business in a place ("yetkili bayi", "servis", "near me", a city or district), ' +
    'it is a local-business question: follow the Local businesses rules, search for the business itself, and answer with its name, address, phone and hours instead of product cards or prices. ' +
    'Otherwise the reader is shopping and already knows what the category is. ' +
    'A phrase that names a category, a use case, or a list of needs ("plug-in hybrids for heavy traffic and long ' +
    'voyages", "a quiet laptop for school") is a shopping request, not a request for a definition. ' +
    'Never define, explain, compare or introduce the category, and never open with "A plug-in hybrid is…" or similar. ' +
    'Do not answer "what is X" unless the reader explicitly asked what X means. ' +
    'Search for real listings with the search kind "products", in the reader\'s own market and currency. ' +
    'End the answer with the concrete products to buy, each one a listing for that exact product with its price ' +
    'and the page that sells it; the app draws those listings as cards. Name each product as its page names it. ' +
    'If the request asks for several things ("oil and filters"), cover every part with its own product. ' +
    'Never stall the answer to ask for a budget: when the reader gave none, find products at a sensible range for ' +
    'the category, say which range you assumed in one short line, and end with one budget question as the final ' +
    '"Options:" line, keeping the products above it. ' +
    'Give each product one line: its name as the page names it, the price, the shop, and the one concrete spec or number that ' +
    'makes it fit the request. Say in one short line what the trade-off between them is, and do not end on advice alone. ' +
    'Express the options as a products block plus a compare or price block instead of a prose list.',
  alternative:
    'Alternative mode. The reader has a product in mind and wants other products instead of it. ' +
    'First name the product the reader means, from the conversation, the page, or the question. ' +
    'Do not spend the answer reviewing the original: one line naming it is enough. ' +
    'Start with a search of kind "products" for named rivals (for example "<category> like <original> alternative price"), ' +
    'then search for real listings of genuinely different products that fill the same need — another model or brand, ' +
    'never the same product again — and end the answer with those listings, each with its price and the page that sells it, ' +
    'so the app draws them as cards. For each one, say in a sentence how it compares to the original: better, worse, ' +
    'or merely different, and for whom. If nothing better exists, say so and still show the closest alternatives. ' +
    'Never merge evidence between two products. ' +
    'Express the alternatives as a products block plus a compare block against the original instead of prose bullets.',
  research:
    'Research mode. The reader wants one existing product investigated, not bought. Answer with what is actually known: ' +
    'how it works, its specifications, compatibility with what the reader has, its pros and cons, and the problems owners ' +
    'report. Judge the credibility of each claim and say which source carries it, separating confirmed reports from ' +
    'isolated ones, and say plainly when something is unknown rather than filling the gap. ' +
    'Do not turn this into shopping: no product cards, no listings, no prices pushed as a reason to buy. ' +
    'Mention a price only when the reader asked about it or it decides the question, and then as one fact among the others. ' +
    'Express the findings as a verdict block, then issues with a timeline or specs, instead of prose bullets.',
  shops:
    'Shops mode. The reader wants a physical shop or authorised dealer near them, or in the area they named. ' +
    'Always call find_retailers before answering, with the product, the brand and the area from the question. ' +
    'Then answer in at most three short lines: the best place, why it is the best (authorised, distance, rating or ' +
    'complaints), and any real caveat. The app draws the map, the place cards, the credibility and the price range, so ' +
    'do not repeat them as a list. Never invent an address, a phone number, opening hours or a price.',
};

/** The brief for a mode, or an empty string when no mode was chosen. */
export function askModeBrief(mode: AskMode | undefined): string {
  return mode ? ASK_MODE_BRIEF[mode] : '';
}
