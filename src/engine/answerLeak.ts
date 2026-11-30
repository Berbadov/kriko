/**
 * Internal rule text that must never reach the reader: the model sometimes
 * repeats a prompt instruction ("material gap", "this is a dealer question so I
 * cannot give a product list") instead of just answering. The patterns are used
 * both to clean an answer and to grade one in the eval.
 */

export const RULE_LEAK_PATTERNS: readonly RegExp[] = [
  /malzeme\s+eksik/i,
  /\bmaterial\s+gaps?\b/i,
  /\bmaterial\s+(?:is\s+)?missing\b/i,
  /(?:ürün\s+listesi|fiyat(?:\s+bilgisi)?|ürün\s+kartları?)\s+(?:ver(?:emiyorum|emem|mem|miyorum)|sunam(?:ıyorum|am))/i,
  /\bbu\s+bir\s+[^.\n]{0,40}\s+sorusu\s+olduğu\s+için\b/i,
  /\b(?:kurallar(?:ım)?|talimatlar(?:ım)?|yönergeler(?:im)?|sistem\s+istemi)\s+(?:gereği|nedeniyle|uyarınca|izin\s+vermiyor)/i,
  /\b(?:this|that)\s+is\s+a\s+[^.\n]{0,40}\s+(?:question|request),?\s+(?:so|therefore)\s+i\s+(?:can(?:no|')?t|cannot|am\s+not\s+able\s+to|do\s+not|don't)/i,
  /\bi\s+(?:can(?:no|')?t|cannot|am\s+not\s+(?:able|allowed)\s+to)\s+(?:give|provide|list|show)\s+(?:you\s+)?(?:prices?|a\s+product\s+list|product\s+cards?|listings?)\s+(?:because|since|as)\b/i,
  /\b(?:my|these|the)\s+(?:system\s+)?(?:instructions|rules|guidelines|prompt)\s+(?:say|state|require|prevent|do\s+not\s+allow|don't\s+allow)/i,
  /\b(?:Find|Alternative|Research|Shops)\s+mode\b/,
  /\b(?:Bul|Alternatif|Araştır|Mağazalar)\s+modu\b/i,
  /\bfind_retailers\b/i,
  /\bkind\s+"products"/i,
  /\bthe\s+app\s+draws\b/i,
  /\bresearch\s+is\s+complete\b/i,
  /\bkriko\s+block\b/i,
  /\bproduct_page_name\b|\blisting_problem\b|\bpage_checked\b|\bover_budget\b/i,
];

/**
 * The heading the model's history puts above an earlier answer's sources. It
 * is context for the model, never text for the reader.
 */
export const HISTORY_SOURCES_HEADING = 'Sources this answer used:';

const RECAP_HEAD = /^[ \t>*_#-]*(?:sources used|sources|references|kaynaklar|kullanılan kaynaklar|kaynakça)[ \t*_]*:[ \t*_]*/i;
const RECAP_ENTRY = /https?:\/\/|^\s*(?:[-*]\s*)?\[?\d{1,2}\]?[.)]?\s+\S/;

/**
 * Drop a source list written into the end of an answer. The app draws the
 * sources itself, so a model that copies the recap from its history ("Sources
 * this answer used: [1] … — https://…") would show them twice and in English.
 * The history heading is dropped with whatever follows it; a generic
 * "Sources:" or "Kaynaklar:" heading only when every line under it is a
 * citation or a link.
 */
export function stripSourceRecap(text: string): string {
  const own = text.search(/sources this answer used\s*:/i);
  if (own >= 0) {
    const options = text.slice(own).match(/^[ \t]*Options:.*$/m);
    return [text.slice(0, own).trimEnd(), options?.[0].trim()].filter(Boolean).join('\n\n');
  }
  const lines = text.split('\n');
  for (let index = lines.length - 1; index >= 0; index--) {
    const head = lines[index].match(RECAP_HEAD);
    if (!head) continue;
    const rest = [lines[index].slice(head[0].length), ...lines.slice(index + 1)].filter((line) => line.trim());
    if (rest.length && rest.every((line) => RECAP_ENTRY.test(line))) {
      return lines.slice(0, index).join('\n').trimEnd();
    }
    return text;
  }
  return text;
}

/** True when any internal rule text appears in the answer's prose. */
export function hasRuleLeak(text: string): boolean {
  return RULE_LEAK_PATTERNS.some((pattern) => pattern.test(text));
}

/** The leaking patterns that matched, for a grading report. */
export function ruleLeaks(text: string): string[] {
  return RULE_LEAK_PATTERNS.filter((pattern) => pattern.test(text)).map((pattern) => pattern.source.slice(0, 48));
}

/**
 * Drop each sentence that carries rule text and keep the rest. Visual blocks
 * (fenced code) are left alone. When every sentence of the answer leaks, the
 * text is returned unchanged: an odd answer beats an empty one.
 */
export function stripRuleLeaks(text: string): string {
  if (!hasRuleLeak(text)) return text;
  const lines = text.split('\n');
  const out: string[] = [];
  let fenced = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      fenced = !fenced;
      out.push(line);
      continue;
    }
    if (fenced || !hasRuleLeak(line)) {
      out.push(line);
      continue;
    }
    const indent = line.match(/^(\s*(?:[-*]\s+|\d+[.)]\s+)?)/)?.[1] ?? '';
    const body = line.slice(indent.length);
    const kept = body.split(/(?<=[.!?])\s+/).filter((sentence) => !hasRuleLeak(sentence));
    if (kept.length) out.push(`${indent}${kept.join(' ')}`);
  }
  const cleaned = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return cleaned || text;
}
