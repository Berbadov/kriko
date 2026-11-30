/**
 * Deliberately narrow routing for answers that need no current facts.
 *
 * Own keys send eligible questions to GLM 5.3 Flash (Z.ai, hosted by Mistral)
 * at low reasoning effort; hosted turns send them to the gateway's
 * `kriko-agent` job, which DeepSeek V4.1 Flash answers. GLM replaced Ministral
 * 3B/8B after a head-to-head in which the small models answered an English
 * question in Spanish, got unit-price and discount arithmetic wrong, and
 * invented specs for a phone that does not exist
 * (docs/mobile-mistral-serving-plan-2026-11-09.md). GLM Flash sometimes
 * reports `backend_out_of_capacity`, so the caller falls back to Mistral Small.
 *
 * Since 9 Nov it also takes stable product concepts ("What does IP68 mean?",
 * "OLED nedir?") and plain arithmetic. Measured: a research turn costs ~$0.012,
 * about 90% of it Linkup search, while GLM Flash answers these for ~$0.00004.
 * Brands, model numbers, prices and buying advice still go to research.
 */
export const QUICK_MODEL = 'zai-glm-5-3-flash';
export const QUICK_FALLBACK_MODEL = 'mistral-small-2603';
export type CheapRoute = typeof QUICK_MODEL;

const EXCLUDED = /\b(?:today|current(?:ly)?|latest|recent|news|price|cost|available|availability|release|version|update|202[4-9]|203\d|buy|buying|best|recommend(?:ation)?|compare|versus|vs\.?|review|reviews|seller|merchant|product|model number|compatib(?:le|ility)|recall|safety|dose|dosage|symptom|diagnos(?:e|is)|treat(?:ment)?|medicine|medical|doctor|lawyer|legal|lawsuit|law|tax|invest(?:ment|ing)|stock|crypto|financial|finance|interest rate|mortgage|insurance|warranty|company|president|ceo|exchange rate|currency|bleeding|aspirin|headache|migraine|kanama|ilaç|doz|tedavi|baş ağrısı|hukuk|dava|vergi|yatırım|kur|where|near|nearby|store|shop|dealer|nerede|mağaza|magaza|satıcı|satici|fiyat|nereden)\b/i;
const URL = /(?:https?:\/\/|\bwww\.)|\b[\w-]+\.(?:com|org|net|io|ai|gov|edu)\b/i;
const PERSONAL = /\b(?:my|mine|me|i am|i'm|we|our|you|your|this (?:page|site|screen|image|photo|screenshot|document|file)|attached|uploaded|above|below|in the picture|in the screenshot)\b/i;
// Advice, fit and market questions need the product in front of the reader and
// today's facts, so they belong to the sourced research route, not quick.
const NEEDS_MARKET = /\b(?:good|better|enough|worth|should|choose|pick|ideal|typical|average|cheap(?:er|est)?|budget|quality|faster|slower|quieter|louder|brighter|dimmer|larger|smaller|heavier|lighter|which|worst|deal)\b/i;
// A device's own property ("How much RAM does a laptop have?") is product-specific
// even without a brand; a standard that merely works on a phone ("Does NFC work
// through a phone case?") is not.
const PRODUCT_FACT = /\b(?:phone|laptop|tablet|television|tv|camera|earbuds?|headphones?|monitor|refrigerator|fridge|oven|vacuum|car)\b[^?]*\b(?:have|has|need|capacity|spec(?:s|ification)?|battery|screen|ram|storage|weight|size|last|life)\b/i;
const STATIC_TOPICS = /\b(?:photosynthesis|fotosentez|gravity|yerçekimi|evaporation|buharlaşma|condensation|yoğunlaşma|fractions?|kesir|metaphor|metafor|simile|benzetme|grammar|dil bilgisi|prime number|asal sayı|multiplication|çarpma|division|bölme|addition|toplama|subtraction|çıkarma|solar system|güneş sistemi|water cycle|su döngüsü|noun|isim|verb|fiil|adjective|sıfat|adverb|zarf|punctuation|noktalama|alliteration|hyperbole|abartma|ecosystem|ekosistem|food chain|besin zinciri|molecule|molekül|atom|cell|hücre|evolution|evrim|natural selection|magnetism|manyetizma|electricity|elektrik|geometry|geometri|algebra|cebir|perimeter|area|alan|volume|hacim|democracy|demokrasi|federalism|plate tectonics|levha tektoniği|osmosis|osmoz|newton's laws|mitosis|mitoz|refraction|kırılma|convection|conduction|taşınım|iletim)\b/i;

// Stable product/tech concepts a shopper asks about before buying. Their
// meaning does not change with the market, so searching the web for them
// (2-3 paid searches, ~$0.011) buys nothing over GLM Flash (~$0.00004).
const TECH_CONCEPTS = /\b(?:oled|amoled|qled|mini[- ]?led|micro[- ]?led|lcd|ips panel|va panel|burn[- ]?in|refresh rate|hz|hdr10?\+?|dolby vision|nits?|ppi|dpi|ip[56]\d|water resistance|mah|watt[- ]?hours?|wh|fast charging|wireless charging|qi2?|usb[- ]?c|thunderbolt|bluetooth|aptx|ldac|aac codec|codec|anc|active noise cancell?ation|noise cancell?ing|transparency mode|nfc|5g|lte|esim|wi-?fi ?[67]e?|mesh wi-?fi|cpu|gpu|npu|ram|ssd|hdd|nvme|cache|cores?|clock speed|ghz|megapixels?|aperture|optical zoom|image stabili[sz]ation|ois|sensor size|inverter|btu|kwh|energy rating|enerji sınıfı|suction power|pa suction|hepa|lidar|decibels?|db|watt|amper|voltaj|şarj|batarya|pil ömrü|ekran yenileme|su geçirmezlik|gürültü engelleme|işlemci|ekran kartı|bellek|depolama)\b/i;
// Products and brands keep a question on the research route even when it names a concept.
const BRANDS = /\b(?:apple|iphone|ipad|macbook|airpods|samsung|galaxy|google|pixel|xiaomi|redmi|huawei|honor|oppo|vivo|oneplus|sony|bose|jbl|sennheiser|dyson|shark|roborock|ecovacs|irobot|roomba|lg|tcl|hisense|philips|dell|hp|lenovo|asus|acer|msi|nintendo|playstation|xbox|garmin|fitbit|anker|beko|arçelik|vestel|bosch|siemens|tesla)\b/i;
// "What is 15% of 240?", "240'ın %15'i kaç?", "12.5 * 8".
const ARITHMETIC = /^(?:(?:what(?:'s| is)|calculate|compute|hesapla)\s+)?(?:(?:%\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s?(?:%|percent))\s?of\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?'?(?:ın|in|un|ün|nın|nin|nun|nün)?\s?%\s?\d+(?:[.,]\d+)?'?(?:i|ı|u|ü)?\s?(?:kaç|nedir)?|(?:[\d\s.,+\-*/x×÷()^]|times|multiplied by|divided by|plus|minus|çarpı|artı|eksi|bölü)+(?:=)?)\s?\??$/i;

export function classifyCheapQuestion(question: string, _language: 'en' | 'tr' = 'en'): CheapRoute | null {
  const q = question.replace(/\s+/g, ' ').trim();
  if (!q) return null;
  // Transforming text needs no web, whatever the text happens to mention.
  const translation = /^(?:translate|how do you say|çevir|çevirisi nedir)\b/i.test(q);
  const rewrite = /^(?:rewrite|rephrase|paraphrase|proofread|correct the grammar of|yeniden yaz|başka türlü ifade et|dilbilgisini düzelt)\b/i.test(q);
  if (translation) return q.length <= 2000 ? QUICK_MODEL : null;
  if (rewrite) return q.length <= 2000 ? QUICK_MODEL : null;
  if (URL.test(q) || PERSONAL.test(q) || EXCLUDED.test(q) || NEEDS_MARKET.test(q) || PRODUCT_FACT.test(q)) return null;
  if (q.length <= 120 && /\d/.test(q) && ARITHMETIC.test(q)) return QUICK_MODEL;

  const define = /^(?:define|what does .{1,100} mean\??|what is the meaning of|what's the meaning of|tanımla|.{1,100} ne demek\??|.{1,100} nedir\??)\b/i.test(q);
  const explain = /^(?:explain|what is|what are|what's|how does|how do|why does|why do|açıkla|nasıl çalışır|nedir)\b/i.test(q)
    || /\b(?:nasıl çalışır|ne demek|ne işe yarar|farkı ne(?:dir)?)\??$/i.test(q)
    // "X nedir?" is a definition, not a shopping question, even in the middle of a sentence.
    || /\b(?:nedir|ne demek)\??$/i.test(q);
  if (q.length <= 280 && (define || explain) && STATIC_TOPICS.test(q)) return QUICK_MODEL;
  const rest = q.replace(new RegExp(TECH_CONCEPTS.source, 'gi'), '');
  const modelNumber = /\b(?=[\w-]*\d)(?=[\w-]*[a-z])[a-z0-9]+(?:-[a-z0-9]+)*\b/i.test(rest); // WH-1000XM5, S25, V15
  const localOrOpinion = /\b(?:like|coverage|near me|worth)\b/i.test(q) || /\bin [A-ZÇĞİÖŞÜ][a-zçğıöşü]+/.test(q);
  if (q.length <= 200 && (define || explain) && TECH_CONCEPTS.test(q) && !BRANDS.test(q) && !modelNumber && !localOrOpinion) return QUICK_MODEL;
  // A short question that names a stable concept and asks nothing about the
  // market ("HEPA filter ne işe yarar?", "does NFC work through a case?") is the
  // same kind of answer: GLM Flash knows it, and a search buys nothing. It must
  // be a real question, not a bare imperative ("Explain gravity").
  const asks = /\?\s*$/.test(q) || /\b(?:nedir|ne demek|ne işe yarar|nasıl çalışır|mi|mı|mu|mü)\??\s*$/i.test(q);
  const concept = asks && q.length <= 160 && TECH_CONCEPTS.test(q) && !BRANDS.test(q) && !modelNumber && !localOrOpinion;
  if (concept) return QUICK_MODEL;
  return null;
}

export function isTransformRequest(question: string): boolean {
  return /^(?:translate|how do you say|çevir|çevirisi nedir|rewrite|rephrase|paraphrase|proofread|correct the grammar of|yeniden yaz|başka türlü ifade et|dilbilgisini düzelt)\b/i.test(question.trim());
}
