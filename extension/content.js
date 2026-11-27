// The listing scraper. Its whole job is to report what the page says.
//
// Before Phase 6c this file also decided what the page MEANT: which label was
// the fuel type, that "Seri" holds the model while "Model" holds the trim,
// that "110 hp" under "Engine Capacity" is not a displacement. All of that is
// site knowledge, and site knowledge now lives in the pack, as
// `packs/<pack>/adapters/<site>.json`. Two reasons it moved:
//
//   * A site redesign used to require an extension release. It is now a data
//     edit — the same rule the catalog has always been held to.
//   * Interpreting here meant a hardcoded list of car makes in JavaScript, and
//     a make missing from it silently produced a listing nobody could match.
//
// What is left is the part only a browser can do: find label/value pairs in
// markup that changes without notice. Even the labels to look for come down
// the wire from the installed pack (`GET /api/adapters`), so this file carries
// no vocabulary of its own.

function textBySelector(selector) {
  const node = document.querySelector(selector);
  return node ? node.textContent.trim() : null;
}

function cleanText(text) {
  if (!text) return null;
  return text.replace(/\s+/g, " ").trim();
}

// Last resort when no known container selector matches: find the LABEL text
// itself anywhere in the document and read the value next to it. Listing sites
// redesign this markup repeatedly, and every redesign silently zeroed every
// field — the extension kept "working" while the server answered "no identity
// resolved". Anchoring on the label survives a class rename.
//
// `knownLabels` comes from the server, casefolded. With none supplied this
// finds nothing, which is correct: an empty scrape fails open and is visible,
// while a scrape guessed from a stale built-in list is wrong and is not.
// Reduce a label the way the server reduces it, or the scan finds nothing and
// nobody can see why. Combining marks are the trap: "İ".toLowerCase() is "i"
// plus a combining dot, so "İlan No" and "ilan no" are different strings on
// both ends — and the server has already stripped its side, which is what lets
// a pack author write "motor gucu" once instead of enumerating every spelling.
//
// Deliberately NOT `toLocaleLowerCase("tr")`: Turkish casing maps "I" to "ı",
// the server's casefold maps it to "i", and the two ends must agree more than
// either needs to be locally correct.
function foldLabel(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .normalize("NFC")
    .trim()
    .replace(/:$/, "")
    .trim();
}

function extractInfoListByLabelScan(knownLabels) {
  const details = {};
  const wanted = new Set((knownLabels || []).map(foldLabel));
  if (!wanted.size) return details;

  for (const node of document.querySelectorAll(
    "span, div, dt, th, td, strong, b, p, label"
  )) {
    // A label is a leaf or a single wrapped leaf, and nothing else. Every
    // container is visited by the selector above, and `textContent` on one
    // materialises its whole subtree as a string — the expensive half of this
    // walk on a page of several thousand elements. A row with two or more
    // element children cannot be a label anyway: its text is the row's, which
    // is what the length check below refuses a moment later, after paying for
    // it. Skipped here rather than there, and no documented shape is lost —
    // each is inside a leaf, or inside the one wrapper that leaf sits in.
    if (node.childElementCount > 1) continue;
    const text = cleanText(node.textContent);
    if (!text || text.length > 32) continue;
    if (!wanted.has(foldLabel(text)) || details[text]) continue;

    // The value sits next to the label. The comment here has always said "as a
    // sibling, or as the parent's other half when both are wrapped", but only
    // the first of those was ever written, so a row shaped
    // `<div><span>Yıl</span></div><div>2014</div>` — the label wrapped one
    // level deeper than the value — read as nothing at all. Three shapes, in
    // the order of how directly they answer:
    const candidates = [
      // 1. The plain sibling element: …<span>Yıl</span><span>2014</span>…
      node.nextElementSibling && node.nextElementSibling.textContent,
      // 2. Loose text right after the label, with no element around it:
      //    …<span>Yıl</span> 2014… — common wherever the value was never
      //    meant to be styled separately.
      node.nextSibling && node.nextSibling.nodeType === 3
        ? node.nextSibling.textContent
        : "",
      // 3. The parent's other half, which is what the comment promised: the
      //    label is wrapped and the value is the rest of the row. Taking the
      //    parent's text and subtracting the label leaves the value, so long
      //    as the parent holds this label and nothing else of its own.
      node.parentElement && node.parentElement.nextElementSibling
        ? node.parentElement.nextElementSibling.textContent
        : "",
    ];

    for (const candidate of candidates) {
      const value = cleanText(candidate);
      // A candidate equal to the label is the same node read twice, and one
      // that *contains* it is a wrapper we have climbed into rather than a
      // value — both mean this shape was the wrong guess, not that the row is
      // empty. Length-capped for the same reason `text` is: a whole column
      // caught by rule 3 is not a value.
      if (!value || value === text || value.length > 200) continue;
      if (foldLabel(value).includes(foldLabel(text))) continue;
      details[text] = value;
      break;
    }
  }
  return details;
}

function extractInfoList(knownLabels) {
  const details = {};

  const liItems = document.querySelectorAll(
    "ul.classifiedInfoList li, ul[class*='InfoList'] li, .classified-info li, .classifiedInfo li"
  );
  for (const li of liItems) {
    const strong = li.querySelector("strong, span.label, .title, b");
    if (!strong) continue;
    const label = cleanText(strong.textContent);
    let valueText = li.textContent;
    if (strong.textContent) {
      valueText = valueText.replace(strong.textContent, "");
    }
    const value = cleanText(valueText);
    if (label && value) {
      details[label] = value;
    }
  }

  const trItems = document.querySelectorAll(
    "table.classifiedInfo tr, table.classified-info tr, table[class*='InfoList'] tr, .classified-properties tr"
  );
  for (const tr of trItems) {
    const th = tr.querySelector("th, td:first-child");
    const td = tr.querySelector("td:last-child");
    if (!th || !td || th === td) continue;
    const label = cleanText(th.textContent);
    const value = cleanText(td.textContent);
    if (label && value && !details[label]) {
      details[label] = value;
    }
  }

  const dts = document.querySelectorAll("dl dt");
  for (const dt of dts) {
    const dd = dt.nextElementSibling;
    if (!dd || dd.tagName !== "DD") continue;
    const label = cleanText(dt.textContent);
    const value = cleanText(dd.textContent);
    if (label && value && !details[label]) {
      details[label] = value;
    }
  }

  // The label scan runs every time, and what the selectors above found wins
  // where both spoke.
  //
  // It used to run only when `details` was still empty, and that is why a
  // newly added site read almost nothing. The selectors above name one site's
  // own class names — `classifiedInfoList`, `classifiedInfo`,
  // `.classified-properties`. On any other site none of them match, so the
  // whole of `details` came down to the one generic branch, `dl dt`; and a
  // page with a single stray `<dl>` in a footer or a cookie notice filled
  // `details` with one junk pair, which counted as success and suppressed the
  // only scan that reads the labels the *pack* declared. One wrong row, and
  // the real ones never looked for.
  //
  // Merging rather than choosing also drops the premise that a page has
  // exactly one shape. A listing carrying half its facts in a table and half
  // in labelled spans used to yield whichever half was found first.
  const scanned = extractInfoListByLabelScan(knownLabels);
  for (const [label, value] of Object.entries(scanned)) {
    if (!details[label]) details[label] = value;
  }

  return details;
}

// The page's own label/value shapes, for a site with no adapter yet.
//
// A known site asks for the labels its pack declared, so the scan above can
// stop at those. Learning a site has no such list: the whole job is to find
// out what this page calls its fields. So this reads the three shapes almost
// every shop uses — a definition list, a two-cell table row, a list item with
// a bold label — plus two-child blocks whose class says they are a spec or
// detail row, and reports label -> value without deciding what either means.
// The agent maps them; nothing here interprets one.
//
// Bounded twice on purpose. A page with a thousand rows is not more learnable
// for sending a thousand of them, and a prompt is not a database dump.
const EXPLORE_LABELS_MAX = 120;

function extractOwnLabels(knownLabels) {
  const found = {};
  const known = new Set((knownLabels || []).map(foldLabel));

  const keep = (rawLabel, rawValue) => {
    const label = cleanText(rawLabel);
    const value = cleanText(rawValue);
    if (!label || !value) return false;
    if (label.length < 2 || label.length > 60 || value.length > 200) return false;
    if (!/\p{L}/u.test(label)) return false;
    const folded = foldLabel(label);
    if (!folded || known.has(folded) || found[label]) return false;
    // The same wrong-shape traps the declared-label scan already refuses: a
    // container caught whole, or the label read back as its own value.
    if (foldLabel(value).includes(folded)) return false;
    found[label] = value;
    return Object.keys(found).length >= EXPLORE_LABELS_MAX;
  };

  for (const dt of document.querySelectorAll("dl dt")) {
    const dd = dt.nextElementSibling;
    if (dd && dd.tagName === "DD") keep(dt.textContent, dd.textContent);
    if (Object.keys(found).length >= EXPLORE_LABELS_MAX) return found;
  }

  for (const row of document.querySelectorAll("table tr")) {
    const cells = [...row.children].filter(
      (cell) => cell.tagName === "TH" || cell.tagName === "TD");
    if (cells.length === 2) keep(cells[0].textContent, cells[1].textContent);
    if (Object.keys(found).length >= EXPLORE_LABELS_MAX) return found;
  }

  for (const item of document.querySelectorAll("li")) {
    const strong = [...item.children].find((node) =>
      ["STRONG", "B", "LABEL"].includes(node.tagName)
      || (node.classList && node.classList.contains("label")));
    if (!strong) continue;
    const rest = cleanText(item.textContent.replace(strong.textContent, ""));
    keep(strong.textContent, rest);
    if (Object.keys(found).length >= EXPLORE_LABELS_MAX) return found;
  }

  for (const block of document.querySelectorAll(
    "[class*='spec'], [class*='Spec'], [class*='propert'], [class*='Propert'],"
    + "[class*='detail'], [class*='Detail'], [class*='attribute'], [class*='Attribute'],"
    + "[class*='info'], [class*='Info']")) {
    const children = [...block.children].filter((node) => cleanText(node.textContent));
    if (children.length === 2) keep(children[0].textContent, children[1].textContent);
    if (Object.keys(found).length >= EXPLORE_LABELS_MAX) return found;
  }
  return found;
}

function extractTechnicalDetails() {
  const root = document.querySelector("#technical-details, .classifiedTechDetails");
  if (!root) return {};

  const details = {};
  root.querySelectorAll("table tr").forEach(tr => {
    const title = cleanText(tr.querySelector("td.title")?.childNodes?.[0]?.textContent)
      || cleanText(tr.querySelector("td.title")?.textContent);
    const value = cleanText(tr.querySelector("td.value")?.textContent);
    if (title && value && !details[title]) {
      details[title] = value;
    }
  });
  return details;
}


// ── The reader's own page, read by rules the pack declared ───────────────
//
// The damage silhouette and the equipment block are the two things the panel
// renders from the page itself rather than from the engine's answer, and until
// now they were the last site knowledge left in this file: the Turkish words
// that name a damage state, the CSS selectors that find one, the map from a
// Turkish subheading to an English bucket. Every one of them had the same
// failure mode the label lists had before Phase 6c — a site redesign, or a
// second listing site, or a category that is not cars, meant an extension
// release.
//
// They are now `local_panel` in the adapter, and everything below is an
// interpreter for it: it can count, match declared terms, and read declared
// selectors, and it cannot do anything a pack did not ask for. A pack ships no
// code here, which is the boundary `kriko/adapters.py` exists to hold — an
// installed pack must never be able to run script on a page the extension can
// see.

// Term matching folds both sides so a pack author writes one spelling rather
// than every spelling: case, accents, and the dotless i all collapse.
//
// Deliberately not `foldLabel`, which is one character-class away and must
// stay that way. `foldLabel` has to agree with the *server's* casefold, and
// that casefold leaves "ı" alone; a term here is only ever compared against
// text on the page, both ends folded by this function, so it can be kinder.
function foldTerm(text) {
  if (text === null || text === undefined) return "";
  return String(text)
    .replace(/ı/g, "i")
    .replace(/İ/g, "i")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

// A declared term matches when it appears in the folded haystack. Substring
// rather than word-boundary on purpose: "Motor Kaputu" has to match "kaput",
// and an agglutinative language's suffixes are exactly what a word boundary
// would refuse.
function matchesAnyTerm(haystack, terms) {
  const folded = foldTerm(haystack);
  if (!folded) return false;
  return (terms || []).some((term) => {
    const needle = foldTerm(term);
    return needle && folded.includes(needle);
  });
}

function _stateOfHeader(headerText, states) {
  // Array order is precedence, and it has to be: "lokal boyalı" contains
  // "boyalı", so a narrower heading is only reachable if it is tested first.
  for (const state of states || []) {
    if (matchesAnyTerm(headerText, state.header_terms)) return state.key;
  }
  return null;
}

function _headerTextOf(block, headerSelector) {
  const headEl = headerSelector ? block.querySelector(headerSelector) : null;
  const explicit = cleanText(headEl?.textContent);
  if (explicit) return explicit;
  // Fall back to the first non-empty line of textContent — splitting on the
  // first newline hits a blank leading line on the real DOM.
  for (const line of (block.textContent || "").split(/\n+/)) {
    const trimmed = line.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

function _readMeasures(panel) {
  const out = {};
  for (const measure of panel.measures || []) {
    if (!measure || !measure.key) continue;
    const sources = [];
    for (const selector of measure.selectors || []) {
      document.querySelectorAll(selector).forEach((n) => sources.push(cleanText(n.textContent)));
    }
    for (const selector of measure.text_selectors || []) {
      const node = document.querySelector(selector);
      if (node) sources.push(cleanText(node.textContent));
    }
    const currencies = measure.currencies || {};
    // Built from the declared table rather than hardcoded, so a pack for a
    // market that writes its prices differently needs no edit here. The
    // symbols are escaped because "$" is a declared key and a regex operator.
    const symbols = Object.keys(currencies)
      .sort((a, b) => b.length - a.length)
      .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|");
    const terms = (measure.terms || [])
      .map((t) => foldTerm(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s*"))
      .join("|");
    if (!terms || !symbols) continue;
    // One word may sit between the term and the amount ("Tramer kaydı: 12.500 TL").
    const pattern = new RegExp(`(?:${terms})[\\s:]*(?:[^\\d\\s:]{1,12}[\\s:]+)?([\\d.,]+)\\s*(${symbols})`, "i");
    for (const text of sources) {
      if (!text) continue;
      const hit = foldTerm(text).match(pattern);
      if (!hit) continue;
      out[measure.key] = parseAmount(hit[1], true);
      if (measure.currency_key) {
        out[measure.currency_key] =
          currencies[hit[2].toLowerCase()] || measure.default_currency || null;
      }
      break;
    }
    if (!(measure.key in out)) {
      out[measure.key] = null;
      if (measure.currency_key) out[measure.currency_key] = null;
    }
  }
  return out;
}

function extractDamageInfo(panel) {
  const spec = panel || {};
  const states = spec.states || [];
  if (!states.length) return null;

  const found = {};
  for (const state of states) found[state.key] = new Set();
  const limit = spec.max_item_length || 60;

  // An empty selector is a SyntaxError to querySelectorAll, and a pack that
  // declares states but no block_selector is a pack to skip, not to crash on.
  const blockSelector = (spec.block_selector || "").trim();
  const itemSelector = (spec.item_selector || "").trim();
  for (const block of blockSelector ? document.querySelectorAll(blockSelector) : []) {
    const stateKey = _stateOfHeader(_headerTextOf(block, spec.header_selector), states);
    if (!stateKey || !itemSelector) continue;
    block.querySelectorAll(itemSelector).forEach((node) => {
      const name = cleanText(node.textContent);
      if (name && name.length < limit) found[stateKey].add(name);
    });
  }

  // Legacy fallback: only when the declared selectors above produced nothing,
  // because a page that answers the modern markup must not also be read
  // through a looser one.
  const legacy = spec.legacy || {};
  const empty = Object.values(found).every((set) => set.size === 0);
  if (empty && legacy.node_selector) {
    const legacyLimit = legacy.max_item_length || limit;
    for (const node of document.querySelectorAll(legacy.node_selector)) {
      const cls = node.className && typeof node.className === "string" ? node.className : "";
      if (!cls) continue;
      let stateKey = null;
      for (const state of states) {
        if (matchesAnyTerm(cls, state.legacy_class_terms)) { stateKey = state.key; break; }
      }
      if (!stateKey) continue;
      let name = null;
      for (const attribute of legacy.name_attributes || []) {
        name = cleanText(node.getAttribute(attribute));
        if (name) break;
      }
      if (!name) name = cleanText(node.textContent);
      if (name && name.length < legacyLimit) found[stateKey].add(name);
    }
  }

  const damage = {};
  for (const state of states) damage[state.key] = Array.from(found[state.key]).sort();
  return { ...damage, ..._readMeasures(spec) };
}

function _categoryOfHeader(text, categories) {
  for (const category of categories || []) {
    if (matchesAnyTerm(text, category.terms)) return category.key;
  }
  return null;
}

function _findEquipmentCategory(node, spec) {
  // Walk up to the nearest container then back through previous siblings
  // looking for a heading that names one of the declared buckets.
  let walker = node;
  let hops = 0;
  while (walker && hops < 6) {
    let sib = walker.previousElementSibling;
    while (sib) {
      if (/^H[1-6]$/.test(sib.tagName) || /title|head|category|subhead/i.test(sib.className || "")) {
        const hit = _categoryOfHeader(cleanText(sib.textContent), spec.categories);
        if (hit) return hit;
      }
      const inner = sib.querySelector?.("h2, h3, h4, h5, h6, .title, .head, .category");
      if (inner) {
        const hit = _categoryOfHeader(cleanText(inner.textContent), spec.categories);
        if (hit) return hit;
      }
      sib = sib.previousElementSibling;
    }
    walker = walker.parentElement;
    hops += 1;
  }
  return null;
}

function extractEquipment(panel) {
  const spec = (panel && panel.equipment) || {};
  if (!spec.block_selector) return {};
  const damageSpec = panel || {};
  const buckets = {};
  const ensure = (key) => (buckets[key] = buckets[key] || new Set());
  const fallback = spec.fallback_category || "Other";
  const limit = spec.max_item_length || 60;

  const isSelected = (cls) =>
    matchesAnyTerm(cls, spec.selected_class_terms) &&
    !matchesAnyTerm(cls, spec.unselected_class_terms);

  for (const block of document.querySelectorAll(spec.block_selector)) {
    block.querySelectorAll(spec.item_selector || "li").forEach((node) => {
      // Skip nodes that are actually damage entries — they belong to the
      // silhouette above and are read there instead.
      if (damageSpec.item_selector && node.matches?.(damageSpec.item_selector)) return;
      if (damageSpec.block_selector && node.closest?.(damageSpec.block_selector)) return;
      const cls = node.className && typeof node.className === "string" ? node.className : "";
      if (!isSelected(cls)) return;
      const text = cleanText(node.textContent);
      if (!text || text.length <= 1 || text.length >= limit) return;
      ensure(_findEquipmentCategory(node, spec) || fallback).add(text);
    });
  }

  // Fallback: header-walk for pages with no recognised container.
  if (Object.keys(buckets).length === 0 && spec.header_selector) {
    const headers = Array.from(document.querySelectorAll(spec.header_selector)).filter(
      (h) =>
        matchesAnyTerm(h.textContent || "", spec.section_terms) ||
        _categoryOfHeader(h.textContent || "", spec.categories)
    );
    for (const head of headers) {
      const category = _categoryOfHeader(cleanText(head.textContent), spec.categories) || fallback;
      let cursor = head.nextElementSibling;
      let hops = 0;
      while (cursor && hops < 4) {
        cursor.querySelectorAll(spec.item_selector || "li").forEach((node) => {
          const cls = node.className && typeof node.className === "string" ? node.className : "";
          if (!isSelected(cls)) return;
          const text = cleanText(node.textContent);
          if (text && text.length < limit) ensure(category).add(text);
        });
        if (ensure(category).size > 0) break;
        cursor = cursor.nextElementSibling;
        hops += 1;
      }
    }
  }

  const grouped = {};
  for (const [category, set] of Object.entries(buckets)) {
    grouped[category] = Array.from(set).sort();
  }
  return grouped;
}

// ── the page's own account of its product ───────────────────────────────
//
// B149. On a site no pack has an adapter for, the label scan above has nothing
// to look for, and the reader saw it as "Panel, but empty" or "Wrong product
// read". Most product pages already say what they sell, in a vocabulary no
// site owns: schema.org JSON-LD, written for search engines. AutoScout24's
// listing carries a `Car` with its manufacturer, model, production date,
// gearbox and odometer; MediaMarkt's a `Product` with its brand and GTIN.
//
// So this reads that, and only that — no site's class names, no site's words.
// The properties go on the wire as `ld:<property>` fields, flattened one level
// (`ld:vehicleEngine.fuelType`), and what they *mean* for a category is the
// pack's any-site adapter's business, exactly as the page's labels are.

// schema.org types that name a thing someone buys. A closed vocabulary of the
// standard, not data that grows with coverage.
const LD_PRODUCT_TYPES = new Set([
  "product", "individualproduct", "productmodel",
  "vehicle", "car", "motorcycle", "busorcoach", "motorizedbicycle",
]);
// The more specific of the two when a page nests one in the other, as
// AutoScout24 does (a `Product` whose offer's `itemOffered` is the `Car`).
const LD_VEHICLE_TYPES = new Set(["vehicle", "car", "motorcycle", "busorcoach", "motorizedbicycle"]);
// These name a different product's relationship to the offered item, never
// another sale candidate. Keep the relationship's text as context.
const LD_RELATED_PROPERTIES = new Set(["isaccessoryorsparepartfor", "isconsumablefor", "isrelatedto", "issimilarto"]);

function _ldTypes(node) {
  const raw = node && node["@type"];
  return (Array.isArray(raw) ? raw : [raw])
    .filter((one) => typeof one === "string")
    .map((one) => one.replace(/^.*[/#:]/, "").toLowerCase());
}

// Every object in the JSON-LD blocks, depth-first. Pages wrap the product in
// `@graph`, in an `Offer`'s `itemOffered`, in a `BuyAction`'s `object`; walking
// everything finds it wherever it is put.
function _ldNodes() {
  const out = [];
  const walk = (value, depth) => {
    if (depth > 8 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach((one) => walk(one, depth + 1)); return; }
    out.push(value);
    Object.values(value).forEach((one) => walk(one, depth + 1));
  };
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { walk(JSON.parse(script.textContent || ""), 0); } catch (_) { /* a broken block is skipped */ }
  }
  // Microdata is the same standard in DOM form. Read only properties owned
  // by this scope, so a recommendation's SKU cannot leak into the product.
  const readScope = (root, depth = 0) => {
    if (depth > 8) return {};
    const node = { "@type": root.getAttribute("itemtype") || "" };
    for (const field of root.querySelectorAll("[itemprop]")) {
      if (field.parentElement?.closest("[itemscope]") !== root) continue;
      const value = field.hasAttribute("itemscope") ? readScope(field, depth + 1)
        : field.getAttribute("content") ?? field.getAttribute("href")
          ?? field.getAttribute("datetime") ?? cleanText(field.textContent);
      for (const key of (field.getAttribute("itemprop") || "").split(/\s+/)) {
        if (key && node[key] === undefined) node[key] = value;
      }
    }
    return node;
  };
  for (const scope of document.querySelectorAll("[itemscope][itemtype]")) {
    if (!scope.parentElement?.closest("[itemscope]")) walk(readScope(scope), 0);
  }
  return out;
}

// A property's value as page text: a string as it is, a number as digits, a
// `Brand` or `Organization` by its name, a `QuantitativeValue` by its value.
function _ldText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return cleanText(value) || "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return _ldText(value[0]);
  if (typeof value === "object") {
    if (value.name !== undefined) return _ldText(value.name);
    if (value.value !== undefined) return _ldText(value.value);
  }
  return "";
}

const LD_SKIP = new Set(["@context", "@id", "image", "url", "offers", "review",
  "aggregaterating", "description", "logo", "potentialaction", "sameas"]);

function _ldFlatten(node, fields) {
  for (const [key, value] of Object.entries(node)) {
    if (LD_SKIP.has(key.toLowerCase())) continue;
    if (key.toLowerCase() === "additionalproperty") {
      for (const property of (Array.isArray(value) ? value : [value])) {
        if (!property || typeof property !== "object") continue;
        const label = _ldText(property.name || property.propertyID);
        const figure = _ldText(property.value);
        const unit = _ldText(property.unitText || property.unitCode);
        if (label && figure && label.length <= 80 && figure.length <= 200) {
          fields[`ld:additionalProperty.${label}`] = `${figure}${unit ? ` ${unit}` : ""}`;
        }
      }
    }
    const text = _ldText(value);
    if (text && text.length <= 200 && !fields[`ld:${key}`]) fields[`ld:${key}`] = text;
    // One level into a nested thing (an engine, an odometer reading), so its
    // own properties are readable by name; its unit rides beside the value.
    const inner = Array.isArray(value) ? value[0] : value;
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      for (const [sub, subValue] of Object.entries(inner)) {
        if (sub.startsWith("@") || LD_SKIP.has(sub.toLowerCase())) continue;
        const subText = _ldText(subValue);
        const name = `ld:${key}.${sub}`;
        if (subText && subText.length <= 200 && !fields[name]) fields[name] = subText;
      }
    }
  }
}

function _metaContent(name) {
  const node = document.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
  return cleanText(node && node.getAttribute("content")) || "";
}

// What the page says it sells: `fields` of `ld:*` values, the product's name,
// and whether the page declared a product at all (`typed`) — which is what
// lets an every-site script stay silent on every page that is not one.
function readStructuredProduct() {
  const nodes = _ldNodes();
  const products = nodes.filter((n) => _ldTypes(n).some((t) => LD_PRODUCT_TYPES.has(t)));
  const heading = cleanText(document.querySelector("h1")?.textContent) || "";
  const pageUrl = (value) => {
    try {
      const url = new window.URL(value, window.location.href);
      return `${url.origin}${url.pathname.replace(/\/$/, "")}`;
    } catch (_) { return ""; }
  };
  const current = pageUrl(window.location.href);
  const canonical = pageUrl(document.querySelector('link[rel="canonical"]')?.getAttribute("href"));
  const idKey = (value) => {
    try { return new window.URL(value, window.location.href).href; }
    catch (_) { return String(value || ""); }
  };
  const ids = new Map();
  for (const node of nodes.filter((one) => one["@id"])) {
    const key = idKey(node["@id"]);
    const previous = ids.get(key);
    // An @id-only reference must never replace the complete graph node.
    if (!previous || Object.keys(node).length > Object.keys(previous).length) ids.set(key, node);
  }
  const resolve = (node) => node && (ids.get(idKey(node["@id"])) || node);
  const mainEntities = nodes.filter((node) => _ldTypes(node).some((type) =>
    ["webpage", "itempage"].includes(type)) &&
    (!node.url && !node["@id"] || [node.url, node["@id"]].some((url) =>
      url && (pageUrl(url) === current || (canonical && pageUrl(url) === canonical))))).flatMap((node) =>
      (Array.isArray(node.mainEntity) ? node.mainEntity : [node.mainEntity]).map(resolve));
  const offeredItems = new Set(products.flatMap((node) =>
    (Array.isArray(node.offers) ? node.offers : [node.offers])
      .map(resolve).map((offer) => resolve(offer?.itemOffered)).filter(Boolean)));
  const relatedItems = new Set(products.flatMap((node) => Object.entries(node)
    .filter(([key]) => LD_RELATED_PROPERTIES.has(key.toLowerCase()))
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]).map(resolve))));
  const roots = products.filter((node) => !offeredItems.has(node) && !relatedItems.has(node));
  const tokenSet = (value) => new Set((cleanText(value) || "").toLowerCase().match(/[\p{L}\p{N}]+(?:[-./][\p{L}\p{N}]+)*/gu) || []);
  const headingTokens = tokenSet(heading);
  const listed = nodes.some((node) => _ldTypes(node).includes("itemlist"));
  const nonProductPage = nodes.some((node) => _ldTypes(node).some((type) =>
    ["collectionpage", "searchresultspage", "article", "newsarticle", "blogposting"].includes(type)));
  const candidateScore = (node) => {
    const urls = [node.url, node.mainEntityOfPage?.["@id"], node.mainEntityOfPage];
    const urlMatch = urls.some((url) => typeof url === "string" &&
      (pageUrl(url) === current || (canonical && pageUrl(url) === canonical)));
    const main = mainEntities.includes(node);
    const nameTokens = tokenSet(_ldText(node.name));
    const nameMatch = nameTokens.size >= 2 && [...nameTokens].every((word) => headingTokens.has(word));
    return { node, score: (main ? 100 : 0) + (urlMatch ? 80 : 0) + (nameMatch ? 40 : 0),
      signals: [...(main ? ["main-entity"] : []), ...(urlMatch ? ["page-url"] : []), ...(nameMatch ? ["heading"] : [])] };
  };
  const ranked = roots.map(candidateScore).sort((a, b) => b.score - a.score);
  const first = ranked[0];
  const identityKey = (node) => [node.name, node.sku, node.mpn, node.gtin].map(_ldText).join("|");
  const tied = first && ranked[1] && first.score === ranked[1].score &&
    identityKey(first.node) !== identityKey(ranked[1].node);
  const primary = first && !tied && (first.score > 0 || (roots.length === 1 && !listed && !nonProductPage))
    && (!nonProductPage || first.signals.includes("main-entity"))
    && (!listed || first.score >= 80) ? first.node : null;
  // Only merge a more specific item actually offered by this primary
  // product. Unrelated Product/Vehicle nodes never form one identity.
  const offers = primary && (Array.isArray(primary.offers) ? primary.offers : [primary.offers]);
  const offered = (offers || []).map(resolve).map((offer) => resolve(offer?.itemOffered));
  const vehicle = offered.find((node) => node && _ldTypes(node).some((type) => LD_VEHICLE_TYPES.has(type)))
    || (primary && _ldTypes(primary).some((type) => LD_VEHICLE_TYPES.has(type)) ? primary : null);
  const outer = primary === vehicle ? null : primary;
  const chosen = [vehicle, outer].filter(Boolean);

  const fields = {};
  for (const node of chosen) {
    _ldFlatten(node, fields);
    for (const [key, value] of Object.entries(node)) {
      if (!LD_RELATED_PROPERTIES.has(key.toLowerCase())) continue;
      const names = (Array.isArray(value) ? value : [value]).map(resolve).map(_ldText).filter(Boolean);
      if (names.length) fields[`ld:${key}`] = names.join("; ").slice(0, 200);
    }
  }
  if (chosen.length) {
    fields["ld:@type"] = _ldTypes(chosen[0]).find((type) => LD_PRODUCT_TYPES.has(type)) || "";
    const crumbs = nodes.find((n) => _ldTypes(n).includes("breadcrumblist"));
    const names = ((crumbs && crumbs.itemListElement) || [])
      .map((item) => _ldText(item && (item.name !== undefined ? item.name : item.item)))
      .filter(Boolean);
    if (names.length) fields["ld:breadcrumb"] = names.join(" > ").slice(0, 300);
  }

  // What it costs and who is selling it. `offers` and `aggregateRating` are
  // skipped by `_ldFlatten` because each is a nested object with its own
  // vocabulary; they are read here instead, as the handful of properties every
  // shop publishes. The price is the page's own figure — never a guess, and
  // never converted into another currency.
  const setField = (key, value) => {
    const text = _ldText(value);
    if (text && text.length <= 200 && !fields[key]) fields[key] = text;
  };
  const offerNodes = chosen.flatMap((node) =>
    (Array.isArray(node.offers) ? node.offers : [node.offers])
      .map(resolve).filter(Boolean));
  const offer = offerNodes.find((one) => _ldText(one.price) || _ldText(one.lowPrice))
    || offerNodes[0];
  if (offer) {
    setField("ld:price", offer.price ?? offer.lowPrice ?? offer.highPrice);
    setField("ld:priceCurrency", offer.priceCurrency);
    setField("ld:offerCount", offer.offerCount);
    setField("ld:lowPrice", offer.lowPrice);
    setField("ld:highPrice", offer.highPrice);
    // The seller's own "was" price, where the markup labels one: it is the
    // seller's claim, and the engine judges it against what the page said before.
    const specs = [].concat(offer.priceSpecification || []).map(resolve).filter(Boolean);
    const listed = specs.find((one) => /list|strike|msrp|original/i.test(_ldText(one.priceType)));
    if (listed) setField("ld:listPrice", listed.price);
    const seller = resolve(offer.seller);
    setField("ld:seller", seller ? (seller.name ?? seller) : offer.seller);
    // `InStock` rather than the whole `https://schema.org/InStock`: the URL is
    // the standard's shape, and the word is the fact.
    const availability = _ldText(offer.availability).replace(/^.*[/#:]/, "");
    if (availability) setField("ld:availability", availability);
  }
  const rating = chosen.map((node) => resolve(node.aggregateRating)).find(Boolean);
  if (rating) {
    setField("ld:ratingValue", rating.ratingValue);
    setField("ld:reviewCount", rating.reviewCount ?? rating.ratingCount);
    setField("ld:bestRating", rating.bestRating);
  }
  // Open Graph's product price, for a shop that publishes no JSON-LD offer.
  // Only where the structured data said nothing, so the two cannot disagree.
  for (const [key, meta] of [
    ["ld:price", "product:price:amount"], ["ld:price", "og:price:amount"],
    ["ld:priceCurrency", "product:price:currency"], ["ld:priceCurrency", "og:price:currency"],
  ]) {
    if (!fields[key]) setField(key, _metaContent(meta));
  }

  const ogTitle = _metaContent("og:title");
  // A vehicle's own name before the listing's: AutoScout24's outer `Product`
  // is named "Mercedes-Benz for € 18,000". The heading before the share title,
  // which carries the shop's suffix ("… | MediaMarkt").
  const name = [
    vehicle && _ldText(vehicle.name),
    outer && _ldText(outer.name),
    heading.length <= 160 ? heading : "",
    ogTitle.split(" | ")[0],
    (cleanText(document.title) || "").split(" | ")[0],
  ].find((one) => one && one.length >= 3) || "";

  const ogProduct = /^(?:og:)?product(?::item)?$/i.test(_metaContent("og:type"));
  const typed = chosen.length > 0 || (!products.length && !nonProductPage && !listed && ogProduct);
  const description = chosen.map((node) => _ldText(node.description)).find(Boolean)
    || (typed ? _metaContent("description") || _metaContent("og:description") : "");
  return { fields, name: name.slice(0, 240), typed, description,
    recognition: { status: chosen.length ? "product" : products.length && !nonProductPage ? "ambiguous" : typed ? "product" : "untyped",
      source: chosen.length ? "structured-data" : ogProduct ? "open-graph" : "heading",
      signals: chosen.length ? first.signals : [], candidates: products.length } };
}

// ── what the page shows as a price ──────────────────────────────────────
//
// Structured data is the page's own statement of its price. A shop that
// publishes none still prints one beside the title, and the price memory is
// worth having there too. Read conservatively and only on a page that says it
// is a product: a price-shaped string on an article is not a price.

// A sign before the amount ("₺ 2.450.000", "€ 120.000") or after it ("2.450.000 TL"). The
// old pattern let `\D{0,3}` swallow a leading sign, so a prefix sign was lost and the card
// was read as having no currency.
const PRICE_SIGN = "TL|₺|€|\\$|£|EUR|USD|GBP|TRY";
const PRICE_AMOUNT = "\\d{1,3}(?:[.,\\s]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";
const PRICE_TEXT = new RegExp(`^(?:(${PRICE_SIGN})\\s*)?\\D{0,2}(${PRICE_AMOUNT})\\s*(${PRICE_SIGN})?$`, "i");
// What the app compares a budget with is the ISO code, not the sign the shop printed.
const CURRENCY_ISO = { "TL": "TRY", "₺": "TRY", "€": "EUR", "$": "USD", "£": "GBP" };
const PRICE_HINT = /price|fiyat|prix|preis|precio|prezzo|cost|amount/i;
// Whole words of a class name: "old-price" and "oldPrice" are the struck price, "bold", "holder",
// "gold" and "playlist" are not.
const WAS_WORDS = new Set(["old", "was", "strike", "striked", "strikethrough", "eski", "list", "instead",
  "before", "regular", "msrp", "former", "crossed", "indirimsiz"]);
const WAS_HINT = {
  test(text) {
    return String(text).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/)
      .some((word) => WAS_WORDS.has(word));
  },
};

// The number in an amount as a page prints it: "5.240,00" is 5240, "5.240" is 5240, "12,5" is 12.5.
// The engine reads prices the same way (`pricewatch.parse_amount`).
function parseAmount(text, allowZero) {
  let clean = String(text).replace(/[^\d.,]/g, "").replace(/^[.,]+|[.,]+$/g, "");
  if (!/\d/.test(clean)) return null;
  if (clean.includes(",") && clean.includes(".")) {
    const decimal = clean.lastIndexOf(",") > clean.lastIndexOf(".") ? "," : ".";
    const thousands = decimal === "," ? "." : ",";
    clean = clean.split(thousands).join("").replace(decimal, ".");
  } else if (clean.includes(",") || clean.includes(".")) {
    const sign = clean.includes(",") ? "," : ".";
    const pieces = clean.split(sign);
    const grouped = pieces.length > 2 || (pieces[pieces.length - 1].length === 3 && pieces[0].length > 0 && pieces[0].length <= 3);
    clean = grouped ? pieces.join("") : pieces.join(".");
  }
  const value = Number(clean);
  return Number.isFinite(value) && (allowZero ? value >= 0 : value > 0) && value < 1e10 ? value : null;
}

function _priceParts(text) {
  const clean = cleanText(text);
  if (!clean || clean.length > 40) return null;
  const hit = clean.match(PRICE_TEXT);
  if (!hit) return null;
  const sign = (hit[1] || hit[3] || "").toUpperCase();
  return { amount: hit[2], sign: CURRENCY_ISO[sign] || sign };
}

function _visible(node) {
  if (!node || !node.isConnected) return false;
  // By style rather than by layout, so a page's hidden duplicate (the mobile
  // price, the one in a closed tab) is not read as the price.
  if (node.closest("[hidden], [aria-hidden='true']")) return false;
  try {
    const style = window.getComputedStyle(node);
    return style.display !== "none" && style.visibility !== "hidden";
  } catch (_) {
    return true;
  }
}

function readShownPrice() {
  const heading = document.querySelector("h1");
  const candidates = [...document.querySelectorAll(
    "[itemprop='price'], [data-price], [class*='price' i], [id*='price' i], [class*='fiyat' i]")]
    .filter((node) => node.children.length <= 2 && _visible(node)
      // A header's mini-cart total is not the product's price.
      && !node.closest("header, nav, footer, aside, [class*='mini-cart' i], [class*='minicart' i], [id*='minicart' i]"));
  // The price that follows the product's own heading is the product's; a price before it
  // belongs to something else on the page. Without a heading the first one stands.
  if (heading) {
    const after = candidates.filter((node) => heading.compareDocumentPosition(node) & 4 /* DOCUMENT_POSITION_FOLLOWING */);
    if (after.length) candidates.splice(0, candidates.length, ...after);
  }
  let now = null;
  let nowNode = null;
  for (const node of candidates) {
    const attr = node.getAttribute("content") || node.getAttribute("data-price");
    const own = _priceParts(attr || node.textContent);
    if (!own) continue;
    const tag = `${node.className || ""} ${node.id || ""}`;
    if (WAS_HINT.test(tag) || node.closest("del, s, strike")) continue;
    if (!PRICE_HINT.test(tag) && !node.hasAttribute("itemprop") && !node.hasAttribute("data-price")) continue;
    now = own;
    nowNode = node;
    break;
  }
  if (!now) return {};
  const out = { "shown:price": now.amount };
  if (now.sign) out["shown:currency"] = now.sign;
  // The struck-through price in the same block, if there is one.
  let block = nowNode.parentElement;
  for (let up = 0; block && up < 4; up += 1, block = block.parentElement) {
    if (heading && block.contains(heading) && up > 0) break;
    const struck = [...block.querySelectorAll("del, s, strike, [class*='old' i], [class*='was' i], [class*='strike' i], [class*='eski' i]")]
      .filter((node) => node.matches("del, s, strike") || WAS_HINT.test(`${node.className || ""}`))
      .map((node) => _priceParts(node.textContent)).find(Boolean);
    if (struck) { out["shown:was"] = struck.amount; break; }
  }
  return out;
}

// ── a cart or checkout page ─────────────────────────────────────────────
//
// What the reader is about to pay for, as the page lists it, and the page's
// words for the engine to look for return terms and payment methods in. Best
// effort by design: when no line is found the engine falls back to the
// products the reader looked at on this shop in the last day and a half.

const CART_LINES = "[class*='cart-item' i], [class*='cartitem' i], [class*='basket-item' i], [class*='line-item' i], [class*='lineitem' i], [class*='sepet' i] li, [data-cart-item], [class*='order-item' i], [class*='product-line' i]";

// A class-name selector also matches the list that holds the lines and the parts inside a line
// (`cart-items`, `cart-item__name`): one product then came out two, three or four times.
// A line is a matched block that has a name and a price of its own; a block holding such lines
// is their wrapper, and a part inside a line is not a line.
function _cartName(node) {
  return node.querySelector("a, h2, h3, h4, [class*='name' i], [class*='title' i]");
}
function _cartLike(node) {
  return !!_cartName(node) && !!node.querySelector("[class*='price' i], [class*='total' i], [class*='fiyat' i]");
}
function cartLineNodes(root, all) {
  const inner = all.filter((one) => one !== root && root.contains(one) && _cartLike(one));
  const lines = inner.filter((one) => !inner.some((other) => other !== one && other.contains(one)));
  return lines.length ? lines.flatMap((one) => cartLineNodes(one, all)) : [root];
}

function readCart() {
  const items = [];
  const matched = [...document.querySelectorAll(CART_LINES)];
  const outer = matched.filter((one) => !matched.some((other) => other !== one && other.contains(one)));
  const nodes = [...new Set(outer.flatMap((one) => cartLineNodes(one, matched)))];
  for (const node of nodes) {
    if (items.length >= 12) break;
    const nameNode = node.querySelector("a, h2, h3, h4, [class*='name' i], [class*='title' i]");
    const name = cleanText(nameNode && nameNode.textContent);
    if (!name || name.length < 3 || name.length > 300) continue;
    let price = null;
    for (const one of node.querySelectorAll("[class*='price' i], [class*='total' i], [class*='fiyat' i]")) {
      if (WAS_HINT.test(`${one.className}`) || one.closest("del, s, strike")) continue;
      price = _priceParts(one.textContent);
      if (price) break;
    }
    const link = node.querySelector("a[href]");
    items.push({ name, price: price ? price.amount : null, currency: price ? price.sign : "",
      url: link ? link.href : "" });
  }
  const main = document.querySelector("main") || document.body;
  return { items, text: cleanText(main ? main.innerText || main.textContent : "").slice(0, 8000) };
}

// ── prices on a results page ────────────────────────────────────────────
//
// A reader who told Kriko what they need sees how each product on a results
// page sits against it, in the page itself: a small mark beside each price.
// Cards are found by shape (a link, an image and a price in one block, six or
// more alike), not by any site's markup, and the verdict comes from the engine
// from the words and the price alone, with no model and no network.

const FIT_MARK = "data-kriko-fit";

function findResultCards() {
  // Start from the prices, not from every link: a results page has a few dozen,
  // and a long page has thousands of links to climb from.
  const priced = [...document.querySelectorAll("[class*='price' i], [class*='fiyat' i], [itemprop='price']")]
    .filter((node) => _priceParts(node.textContent));
  if (priced.length < 6 || priced.length > 800) return [];
  const groups = new Map();
  const seen = new Set();
  for (const node of priced) {
    let card = node.parentElement;
    for (let up = 0; card && up < 5; up += 1, card = card.parentElement) {
      if (card.querySelector("a[href]") && card.querySelector("img, picture")) break;
    }
    if (!card || card === document.body || seen.has(card) || !card.querySelector("img, picture")) continue;
    seen.add(card);
    const key = `${card.tagName}.${(card.className || "").toString().split(/\s+/).sort().join(".")}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  // A product page has one price block; a results page has many alike.
  return best && best.length >= 6 ? best : [];
}

function readResultCard(card) {
  const heading = card.querySelector("h2, h3, h4, [class*='name' i], [class*='title' i]") || card.querySelector("a[title]") || card.querySelector("a");
  const name = cleanText((heading && (heading.getAttribute("title") || heading.textContent)) || "");
  const priceNode = [...card.querySelectorAll("[class*='price' i], [class*='fiyat' i], [itemprop='price']")]
    .filter((n) => !WAS_HINT.test(`${n.className}`) && !n.closest("del, s, strike"))
    .find((n) => _priceParts(n.textContent));
  const price = priceNode ? _priceParts(priceNode.textContent) : null;
  const link = (heading && heading.closest("a[href]")) || card.querySelector("a[href]");
  const original = card.cloneNode(true);
  original.querySelectorAll("[data-kriko-quick],[data-kriko-risk],[data-kriko-summary],[data-kriko-fit],[data-kriko-pill]").forEach((node) => node.remove());
  return { name: (name || "").slice(0, 400), url: link ? link.href : "", price: price ? price.amount : null,
    currency: price ? price.sign : "", text: cleanText(original.textContent || "").slice(0, 600), priceNode };
}

function markResultCard(card, read, fit) {
  const old = card.querySelector(`[${FIT_MARK}]`);
  if (old) old.remove();
  if (!fit || (!fit.reasons.length && fit.score === 50)) return;
  const broken = fit.breaks.length > 0;
  const good = !broken && fit.score >= 60;
  if (!broken && !good) return;
  const mark = document.createElement("span");
  mark.setAttribute(FIT_MARK, broken ? "breaks" : "fits");
  mark.textContent = broken ? `Not for you: ${fit.breaks[0]}` : "Fits you";
  mark.style.cssText = `display:inline-block;margin:2px 6px;padding:2px 7px;border-radius:8px;font:600 11px/1.4 system-ui,'Segoe UI',sans-serif;color:#fff;background:${broken ? "#0b1020" : "#1f3a63"};vertical-align:middle;`;
  (read.priceNode || card).insertAdjacentElement("afterend", mark);
}

let _annotateTimer = null;
function annotateResults() {
  clearTimeout(_annotateTimer);
  _annotateTimer = setTimeout(async () => {
    try {
      // The reader can switch the marks off on the options page.
      const choice = await new Promise((resolve) => {
        try {
          chrome.storage.local.get("buyerMarks", (bag) => resolve(bag || {}));
        } catch (_) {
          resolve({});
        }
      });
      if (choice.buyerMarks === false) return;
      const cards = findResultCards();
      if (!cards.length) return;
      const reads = cards.map((card) => ({ card, read: readResultCard(card) }))
        .filter((one) => one.read.name);
      if (!reads.length) return;
      scanResultCards(reads);
      for (let start = 0; start < reads.length; start += 60) {
        const batch = reads.slice(start, start + 60);
        chrome.runtime.sendMessage({ type: "BUYER_FIT", payload: { items: batch.map(({ read }) => ({
          name: read.name, text: read.text, price: read.price, currency: read.currency })) } },
        (reply) => {
          if (chrome.runtime.lastError || !reply || !reply.ok || !reply.profile) return;
          batch.forEach(({ card, read }, index) => markResultCard(card, read, reply.items[index]));
        });
      }
    } catch (_) {
      // Decoration must never break the page or the scrape.
    }
  }, 1200);
}

// ── the passive risk pill ───────────────────────────────────────────────
//
// One small mark beside the product's own heading, filled from the answer the
// automatic run already produced and left in this page's session result. It
// asks nobody anything: no analysis, no request, no second read of the page.
// Before this, the reader had to know that Kriko existed, press the toolbar
// button and wait, on a page where the answer was already sitting in storage.
//
// The colour is never the only signal — the words say the same thing as the
// dot — and the pill is a real button, so the keyboard reaches it and Enter or
// Space opens the panel through the same toggle a toolbar click uses.
//
// It lives in a shadow root: the page's own `button`, `h1` and `*` rules cannot
// reach into it, and nothing here leaks out into the page's styles. The host is
// a zero-size inline wrapper inside the heading and the pill is drawn out of
// flow after the title, so no line box grows by even a pixel on a heading of
// any size and the page below the title never shifts.
const RISK_PILL_TAG = "kriko-risk-pill";
const RISK_PILL_KEY = "krikoRiskPill";
const RISK_RESULT_PREFIX = "kriko_result_";
let riskPillEnabled = true;
let riskPillEntry = null;

// The words come from the cached answer and nowhere else. A claim count is a
// count of what the engine returned; "no known flaws" is only said for an
// answer that actually recognised the product, so a gap in coverage is never
// painted as a clean bill of health.
function riskPillCopy(entry) {
  if (!entry) return null;
  if (entry.ok === true && entry.result) {
    const result = entry.result;
    const claims = Array.isArray(result.claims) ? result.claims : [];
    if (claims.length) {
      const titles = claims.slice(0, 6)
        .map((claim) => [claim.severity, claim.title].filter(Boolean).join(": "))
        .filter(Boolean);
      return {
        tone: "findings",
        text: `Kriko · ${claims.length} known flaw${claims.length === 1 ? "" : "s"}`,
        title: titles.join("\n") || "Open Kriko",
      };
    }
    if (result.coverage === "MATCHED_NO_DATA" || result.verdict === "recognised") {
      return {
        tone: "positive",
        text: "Kriko · no known flaws",
        title: "Kriko recognises this product and knows no flaws for it.",
      };
    }
    return {
      tone: "neutral",
      text: "Kriko · checked",
      title: "Kriko checked this page but has no verdict to show.",
    };
  }
  // A product page nothing installed covers yet is still a product page: the
  // neutral pill is the honest answer, and it opens the panel where the lookup
  // lives. Everything else — no adapter, an unreadable page, the app not
  // running — says nothing at all.
  if (entry.ok === false && entry.code === "UNKNOWN_PRODUCT") {
    return {
      tone: "neutral",
      text: "Kriko · checked",
      title: "This product is not in the installed catalogs. Open Kriko to look it up.",
    };
  }
  return null;
}

// The heading a product's title lives in. A page with no visible h1 (or one
// only in the masthead) has nothing to sit beside, and gets no pill.
//
// "Header" is not the same as "masthead": real product pages put their <h1>
// inside <article><header> or <main><header>, and excluding every header (as
// this first did) meant the pill never appeared on exactly those shops. Only
// the page banner is refused — a header whose nearest sectioning ancestor is
// the page rather than an article, a section or main.
function _riskPillMasthead(heading) {
  let sawHeader = false;
  for (let node = heading.parentElement; node; node = node.parentElement) {
    const tag = node.tagName;
    if (tag === "ARTICLE" || tag === "SECTION" || tag === "MAIN") return false;
    if (tag === "HEADER") sawHeader = true;
  }
  return sawHeader;
}

function riskPillAnchor() {
  let best = null;
  for (const heading of document.querySelectorAll("h1")) {
    if (!_visible(heading)) continue;
    if (heading.closest("nav, footer, aside, [role='banner'], [role='navigation'], [role='contentinfo'], [role='complementary']")) continue;
    const header = heading.closest("header");
    if (header && _riskPillMasthead(heading)) continue;
    const copy = heading.cloneNode(true);
    copy.querySelectorAll(RISK_PILL_TAG).forEach((node) => node.remove());
    const text = cleanText(copy.textContent);
    if (text.length < 3 || text.length > 400) continue;
    // A product page can carry a short hero heading above its title. The
    // longest visible heading is the product's far more often than the first,
    // and a wrong heading is worse than no pill.
    if (!best || text.length > best.length) best = { heading, length: text.length };
  }
  return best ? best.heading : null;
}

function riskPillStyle() {
  return `
    /* Zero width and height on purpose: the pill is drawn out of the line
       box, so a heading of any size keeps exactly the line height it had.
       Absolute inside this inline wrapper, not fixed, so the page's own flow
       still decides where the title is; the pill sits after the title text
       and cannot land on a control to its left. */
    :host { all: initial; display: inline-block; position: relative;
      width: 0; height: 0; vertical-align: middle; }
    .pill { position: absolute; left: 8px; top: 50%; z-index: 1;
      transform: translateY(-50%);
      display: inline-flex; align-items: center; gap: 6px;
      box-sizing: border-box; max-width: min(78vw, 300px);
      padding: 2px 9px 2px 7px;
      margin: 0; appearance: none; -webkit-appearance: none;
      border: 1px solid rgba(16, 20, 24, .18); border-radius: 999px;
      background: #f7f8f9; color: #101418;
      font: 600 11px/1.45 "Segoe UI", system-ui, -apple-system, sans-serif;
      letter-spacing: .01em; white-space: nowrap; overflow: hidden;
      text-overflow: ellipsis; cursor: pointer;
      transition: background-color 120ms ease, border-color 120ms ease; }
    .pill:hover { background: #ffffff; border-color: rgba(16, 20, 24, .34); }
    .pill:focus-visible { outline: 2px solid #1f3a63; outline-offset: 2px; }
    .label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dot { flex: 0 0 auto; width: 7px; height: 7px; border-radius: 50%;
      background: #6a737c; }
    .pill[data-tone="positive"] .dot { background: #2f6b45; }
    .pill[data-tone="findings"] .dot { background: #9a6413; }
    @media (prefers-color-scheme: dark) {
      .pill { background: #1b2129; color: #e9ecef;
        border-color: rgba(255, 255, 255, .18); }
      .pill:hover { background: #222a33; border-color: rgba(255, 255, 255, .34); }
      .pill:focus-visible { outline-color: #6e96c8; }
      .dot { background: #9aa3ad; }
      .pill[data-tone="positive"] .dot { background: #5fae7d; }
      .pill[data-tone="findings"] .dot { background: #d29a3d; }
    }
    @media (prefers-reduced-motion: reduce) { .pill { transition: none; } }
    @media (max-width: 420px) {
      .pill { font-size: 10.5px; padding: 2px 7px 2px 6px; max-width: min(84vw, 260px); }
    }
  `;
}

function openKrikoPanel() {
  try {
    chrome.runtime.sendMessage({ type: "OPEN_PANEL" }, () => {
      void chrome.runtime.lastError;
    });
  } catch (_) {
    // A page whose worker has gone away keeps the words; the press simply
    // cannot open anything.
  }
}

function removeRiskPill() {
  document.querySelectorAll(RISK_PILL_TAG).forEach((node) => node.remove());
}

// The words are the same count but the answer moved (a re-run named a
// different flaw, or the page it cited changed). `dataset.text` alone cannot
// see that, so the detail and the tone are re-applied to the live button.
function syncRiskPill(host, copy) {
  const button = host.shadowRoot && host.shadowRoot.querySelector("button.pill");
  if (!button) return false;
  button.dataset.tone = copy.tone;
  button.title = copy.title;
  button.setAttribute("aria-label", `${copy.text}. Open the Kriko panel.`);
  const label = button.querySelector(".label");
  if (label && label.textContent !== copy.text) label.textContent = copy.text;
  host.dataset.text = copy.text;
  return true;
}

function paintRiskPill() {
  const copy = riskPillEnabled ? riskPillCopy(riskPillEntry) : null;
  const anchor = copy ? riskPillAnchor() : null;
  const all = document.querySelectorAll(RISK_PILL_TAG);
  const existing = all[0] || null;
  if (!copy || !anchor) {
    if (all.length) removeRiskPill();
    return;
  }
  // One live pill on the right heading is updated in place: rebuilding it on
  // every poll would drop keyboard focus, and a text-only comparison would
  // leave a stale title beside the same count.
  if (all.length === 1 && existing.isConnected && existing.parentElement === anchor) {
    if (syncRiskPill(existing, copy)) return;
  }
  // Any old copy goes, not just the first: a re-render can leave one behind in
  // a heading that was itself detached, and two pills on one title was the
  // failure this whole path exists to avoid.
  if (all.length) removeRiskPill();

  const host = document.createElement(RISK_PILL_TAG);
  host.setAttribute("data-kriko-pill", "");
  host.dataset.text = copy.text;
  host.style.cssText = "all: initial;";
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = riskPillStyle();
  root.appendChild(style);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "pill";
  button.dataset.tone = copy.tone;
  button.setAttribute("aria-label", `${copy.text}. Open the Kriko panel.`);
  button.title = copy.title;
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.className = "label";
  label.textContent = copy.text;
  button.append(dot, label);
  // Let the press reach the button without the page's own handlers (a title
  // wrapped in its product link, a card that opens on mousedown) taking it.
  button.addEventListener("pointerdown", (event) => event.stopPropagation());
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openKrikoPanel();
  });
  // Enter and Space are what a button means, and a real <button> would answer
  // both. Handling them here keeps one press from also firing the browser's
  // synthetic click and opening the panel twice.
  button.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") return;
    event.preventDefault();
    event.stopPropagation();
    openKrikoPanel();
  });
  root.appendChild(button);
  anchor.appendChild(host);
}

function applyRiskPillEntry(entry) {
  riskPillEntry = entry || null;
  paintRiskPill();
}

// The option is read from local storage and the answer from this page's session
// result — the same two places the panel reads. Where session storage is not
// open to content scripts (Firefox), the worker forwards the entry as
// KRIKO_SESSION_UPDATE instead, and pages that already have one are filled by
// the listener below.
//
// The option is read first, on purpose: reading both at once lets a cached
// answer land before the reader's "off" does, and a pill that flashes on every
// listing of a reader who turned it off is worse than one that is a few
// milliseconds late.
function _readRiskPillOption(done) {
  try {
    const got = chrome.storage?.local?.get?.(RISK_PILL_KEY);
    if (got && typeof got.then === "function") {
      got.then((bag) => done(bag || {})).catch(() => done({}));
      return;
    }
  } catch (_) {
    // Fall through to the callback shape older runtimes use.
  }
  try {
    chrome.storage?.local?.get?.(RISK_PILL_KEY, (bag) => done(bag || {}));
  } catch (_) {
    done({});
  }
}

function refreshRiskPill() {
  _readRiskPillOption((bag) => {
    if (bag && typeof bag[RISK_PILL_KEY] === "boolean") {
      riskPillEnabled = bag[RISK_PILL_KEY] !== false;
    }
    paintRiskPill();
    try {
      const key = RISK_RESULT_PREFIX + location.href;
      const got = chrome.storage?.session?.get?.(key);
      if (got && typeof got.then === "function") {
        got.then((stored) => {
          const entry = stored && stored[key];
          if (entry) applyRiskPillEntry(entry);
        }).catch(() => {});
      }
    } catch (_) {
      // No session storage here: the forwarded message above is the path.
    }
  });
}

// Read both once as this script starts: a page reloaded onto an answer the
// session still holds shows its pill before the automatic run is asked
// anything, and a reader whose option is off never sees one flash in.
refreshRiskPill();

// ── product checks in the page ──────────────────────────────────────────

const KRIKO_MARK_STYLE = "display:inline-block;margin:3px 6px;padding:3px 8px;border:1px solid #8a8374;border-radius:10px;font:600 12px/1.5 system-ui;color:#24231f;background:#f4f0e6;cursor:pointer;";
let _resultScanGeneration = 0;

function scanMessage(items, callback) {
  chrome.runtime.sendMessage({ type: "PRODUCT_SCAN", payload: { items } }, (reply) => {
    if (chrome.runtime.lastError) callback({ ok: false, error: "Kriko is not running. Start the app." });
    else callback(reply || { ok: false, error: "No answer from Kriko." });
  });
}

function drawQuickSummary(parent, result, error, anchor = null) {
  parent.querySelector("[data-kriko-summary]")?.remove();
  const box = document.createElement("div");
  box.setAttribute("data-kriko-summary", "");
  box.setAttribute("role", "status");
  box.style.cssText = "padding:12px;margin:8px 0;border:1px solid #7e838b;border-radius:12px;background:#ffffff;color:#101418;font:14px/1.5 system-ui;max-width:620px;";
  const line = (text) => { const p = document.createElement("p"); p.textContent = text; box.appendChild(p); };
  if (error) line(error);
  else {
    line(`${result.name || "Product"} · ${result.level === "unknown" ? "No catalog risk rating" : result.level + " risk"}`);
    for (const claim of (result.claims || []).slice(0, 8)) line(`${claim.severity || "Unrated"}: ${claim.title}. ${claim.advice || claim.body || ""}`);
    if (!(result.claims || []).length) line("No sourced findings.");
    const fresh = result.freshness || {};
    line(`Verified ${fresh.last_verified ? fresh.last_verified.slice(0, 10) : "unknown"}${fresh.stale ? " · stale" : ""}`);
    for (const finding of result.audit?.claims?.items || []) {
      if (finding.status !== "backed") line(`Listing check: “${finding.phrase}”: ${finding.why}`);
    }
    for (const flag of result.audit?.flags || []) line(flag);
    for (const cost of result.costs?.items || []) {
      line(`${cost.title}: ${cost.prices.join(", ")}`);
      const a = document.createElement("a");
      try { if (/^https?:$/.test(new URL(cost.url).protocol)) { a.href = cost.url; a.textContent = "Price source"; a.target = "_blank"; a.rel = "noopener noreferrer"; box.appendChild(a); } } catch (_) { /* invalid source */ }
    }
    if ((result.costs?.missing || []).length) line(`${result.costs.missing.length} findings have no part prices.`);
  }
  const close = document.createElement("button"); close.type = "button"; close.textContent = "Close";
  close.style.cssText = KRIKO_MARK_STYLE; close.onclick = () => box.remove(); box.appendChild(close);
  if (anchor && parent.contains(anchor)) anchor.insertAdjacentElement("afterend", box);
  else parent.appendChild(box);
}

function addQuickButton(parent, anchor, read, known) {
  let button = parent.querySelector("[data-kriko-quick]");
  if (!button) {
    button = document.createElement("button"); button.type = "button";
    button.setAttribute("data-kriko-quick", ""); button.textContent = "Kriko · Quick check";
    button.style.cssText = KRIKO_MARK_STYLE;
    const link = anchor?.closest("a");
    const beside = link && parent.contains(link) ? link : anchor;
    if (beside && beside !== parent) beside.insertAdjacentElement("afterend", button);
    else parent.appendChild(button);
  }
  button.setAttribute("aria-label", `Quick check ${read.name}`);
  button.onclick = (event) => {
    event.preventDefault(); event.stopPropagation();
    if (known) { drawQuickSummary(parent, known, "", button); return; }
    const pageUrl = location.href;
    button.disabled = true; button.textContent = "Kriko · Checking…";
    scanMessage([{ name: read.name, url: read.url, text: read.text || "", fields: read.fields || {} }], (reply) => {
      if (!button.isConnected || location.href !== pageUrl) return;
      button.disabled = false; button.textContent = "Kriko · Quick check";
      drawQuickSummary(parent, reply.items?.[0], !reply.ok || !reply.items?.[0] ? reply.error || "No answer from Kriko." : "", button);
      if (reply.ok && reply.items?.[0]?.audit && parent === document.body) annotateListing(reply.items[0].audit);
    });
  };
  return button;
}

function scanResultCards(reads) {
  const generation = ++_resultScanGeneration;
  const pageUrl = location.href;
  for (const { card, read } of reads) addQuickButton(card, card.querySelector("h2,h3,h4,a"), read);
  for (let start = 0; start < reads.length; start += 60) {
    const batch = reads.slice(start, start + 60);
    scanMessage(batch.map(({ read }) => ({ name: read.name, url: read.url, text: read.text })), (reply) => {
      if (!reply.ok || generation !== _resultScanGeneration || location.href !== pageUrl) return;
      batch.forEach(({ card, read }, index) => {
        const result = reply.items?.[index];
        if (!result || !card.isConnected || readResultCard(card).name !== read.name) return;
        card.querySelector("[data-kriko-risk]")?.remove();
        const badge = document.createElement("span"); badge.setAttribute("data-kriko-risk", result.level);
        const known = ["critical", "high", "medium", "low"].includes(result.level);
        badge.textContent = known ? `Kriko · ${result.level} risk` : result.level === "uncertain" ? "Kriko · Confirm product" : "Kriko · No rating";
        badge.title = (result.claims || []).map((one) => `${one.severity}: ${one.title}`).join("\n") || "No sourced findings.";
        badge.style.cssText = KRIKO_MARK_STYLE + (!known ? "background:#f0f0ec;color:#5f6a75;"
          : result.level === "high" || result.level === "critical" ? "background:#ff8a1f;border-color:#c85a06;color:#1a1206;"
          : result.level === "medium" ? "background:#ffeed3;border-color:#f0740d;color:#9a3d00;" : "");
        (read.priceNode || card).appendChild(badge);
        addQuickButton(card, null, read, result);
      });
    });
  }
}

function clearListingAnnotations() {
  for (const mark of document.querySelectorAll("mark[data-kriko-claim]")) {
    const parent = mark.parentNode; mark.replaceWith(document.createTextNode(mark.textContent)); parent?.normalize();
  }
}

function annotationRange(raw, phrase) {
  // Audit phrases are folded by the engine. Map folded positions back to
  // original text so accented words keep every character when wrapped.
  const chars = []; const offsets = []; let offset = 0;
  for (const char of raw) {
    const folded = char.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/\u0131/g, "i");
    for (const part of folded) { chars.push(part); offsets.push({ start: offset, end: offset + char.length }); }
    offset += char.length;
  }
  const text = chars.join("");
  const wanted = phrase.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/\u0131/g, "i");
  let from = 0;
  while (wanted && from < text.length) {
    const start = text.indexOf(wanted, from);
    if (start < 0) return null;
    const end = start + wanted.length;
    const insideWord = (/[\p{L}\p{N}]/u.test(wanted[0]) && start > 0 && /[\p{L}\p{N}]/u.test(text[start - 1]))
      || (/[\p{L}\p{N}]/u.test(wanted.at(-1)) && end < text.length && /[\p{L}\p{N}]/u.test(text[end]));
    if (!insideWord) return [offsets[start].start, offsets[end - 1].end];
    from = end;
  }
  return null;
}

function annotateListing(audit) {
  clearListingAnnotations();
  if (!audit) return;
  const findings = (audit.claims?.items || []).filter((one) => one.status !== "backed" && one.phrase);
  const tasks = findings.map((one) => ({ phrase: one.phrase, why: one.why, root: document.body }));
  if (audit.reviews?.doubtful) {
    for (const root of document.querySelectorAll("[itemprop='ratingValue'], [class*='rating' i], [class*='review-score' i]")) {
      if (root.textContent.trim().length < 100) tasks.push({ phrase: root.textContent.trim(), why: audit.reviews.notes.join(", "), root });
    }
  }
  if (audit.seller?.level !== "green" && audit.seller?.signals?.seller_name) tasks.push({ phrase: audit.seller.signals.seller_name, why: audit.seller.notes.join(", "), root: document.body });
  let count = 0;
  for (const task of tasks) {
    if (!task.phrase) continue;
    const walker = document.createTreeWalker(task.root, 4);
    const nodes = []; let node; let visited = 0;
    while ((node = walker.nextNode()) && visited++ < 6000) {
      if (node.parentElement?.closest("script,style,noscript,textarea,input,select,button,mark,[contenteditable]:not([contenteditable='false']),[data-kriko-summary],[data-kriko-quick],[data-kriko-pill],[hidden],[aria-hidden='true']")) continue;
      nodes.push(node);
    }
    for (const text of nodes) {
      if (count >= 80) return;
      const range = annotationRange(text.textContent, task.phrase);
      if (!range) continue;
      const hit = text.splitText(range[0]); hit.splitText(range[1] - range[0]);
      const mark = document.createElement("mark"); mark.setAttribute("data-kriko-claim", ""); mark.tabIndex = 0;
      mark.title = `Kriko · ${task.why}`; mark.setAttribute("aria-label", `${hit.textContent}. Kriko: ${task.why}`);
      mark.style.cssText = "background:rgba(31,58,99,.10);color:inherit;text-decoration:underline dotted #1f3a63;text-underline-offset:3px;cursor:help;";
      hit.replaceWith(mark); mark.appendChild(hit); count++;
    }
  }
}

function detectQuickProduct() {
  const heading = document.querySelector("h1");
  if (!heading || findResultCards().length) return;
  const scrape = buildScrape([], {});
  if (!scrape.product?.typed && !Object.keys(readShownPrice()).length) return;
  const name = scrape.product?.name || scrape.title;
  if (!name) return;
  addQuickButton(document.body, heading, { name: name.slice(0, 400), url: location.href, text: (scrape.description || "").slice(0, 2000), fields: scrape.fields });
}

// ── the scrape ──────────────────────────────────────────────────────────

const DESCRIPTION_SELECTORS = [
  "#classifiedDescription .classifiedDescriptionContent",
  "#classifiedDescription",
  ".classifiedDescription",
  "[itemprop='description']",
];

// `fields` is what goes on the wire: the page's own labels, its own values,
// no interpretation. `listing` is what stays here — the panel renders the
// damage and equipment panels locally, and the engine has no rule for them,
// so there is no reason to send them anywhere.
//
// The page's own label/value shapes are collected on known sites too, so
// agents receive new facts when a site changes. `explore` remains accepted
// for older workers that still send it.
//
// Every reader below is tried on its own. An adapter an agent wrote can carry a
// selector the browser refuses, and one refused selector used to take the whole
// scrape down with it: the page was read by nothing, and the panel said "Unable
// to read this page" on a page that was perfectly readable. What one reader
// cannot do is noted in `problems`; the others still answer.
function attempt(problems, name, read, fallback) {
  try {
    return read();
  } catch (error) {
    problems.push(`${name}: ${(error && error.message) || error}`);
    return fallback;
  }
}

function buildScrape(knownLabels, panel, explore) {
  const problems = [];
  const infoList = attempt(problems, "labels", () => extractInfoList(knownLabels), {});
  const technical = attempt(problems, "technical details", extractTechnicalDetails, {});

  // The info list wins a collision. Both tables label a row "Engine Capacity"
  // on the English page and they disagree; deciding which is believable is a
  // range question, and ranges are the adapter's.
  // The page's structured data rides beside its labels, never over them: a
  // label the pack declared is the better evidence where both speak (B149).
  const structured = attempt(problems, "structured data", readStructuredProduct,
    { fields: {}, name: "", typed: false, description: "", recognition: null });
  const fields = { ...structured.fields, ...technical, ...infoList };
  // A shop that publishes no price in its structured data still shows one.
  if (!fields["ld:price"] && !fields["ld:lowPrice"] && structured.typed) {
    Object.assign(fields, attempt(problems, "shown price", readShownPrice, {}));
  }
  // Keep newly introduced labels on known sites too. Otherwise an agent
  // never sees the facts its previous adapter did not know to request.
  const own = attempt(problems, "page labels", () => extractOwnLabels(knownLabels), {});
  for (const [label, value] of Object.entries(own)) {
    if (!fields[label]) fields[label] = value;
  }

  let description = null;
  for (const selector of DESCRIPTION_SELECTORS) {
    description = attempt(problems, "description", () => textBySelector(selector), null);
    if (description) break;
  }
  description = description || structured.description || null;

  return {
    url: window.location.href,
    title: attempt(problems, "title", () => textBySelector("h1.classifiedTitle") || textBySelector("h1"), "")
      || structured.name || cleanText(document.title),
    description,
    fields,
    // What the page says it sells, for the panel to name a product no pack
    // recognises, and `typed` for the worker to leave a non-product page alone.
    product: { name: structured.name, typed: structured.typed,
               recognition: structured.recognition },
    problems,
    listing: {
      damage_info: attempt(problems, "damage panel", () => extractDamageInfo(panel), null),
      equipment: attempt(problems, "equipment panel", () => extractEquipment(panel), {}),
      // The titles, tones, hints and alert rules the panel prints for the two
      // blocks above. They ride with the data they describe, and `listing` is
      // the half of the scrape that never goes on the wire — so the pack's
      // presentation rules reach the renderer without reaching the engine,
      // which has no rule for any of this and should not acquire one.
      panel: attempt(problems, "panel rules", () => presentationOf(panel), {}),
    },
  };
}

// What the renderer needs and nothing else. Selectors are markup knowledge
// that has already been spent by the time the scrape returns, and passing them
// on would invite a second reader of the DOM in the panel.
function presentationOf(panel) {
  const spec = panel || {};
  return {
    states: (spec.states || []).map((state) => ({
      key: state.key,
      title: state.title || null,
      tone: state.tone || "neutral",
      hint: state.hint || null,
    })),
    measures: (spec.measures || []).map((measure) => ({
      key: measure.key,
      currency_key: measure.currency_key || null,
      default_currency: measure.default_currency || null,
      title: measure.title || null,
      tone: measure.tone || "neutral",
      hint: measure.hint || null,
    })),
    sides: spec.sides || [],
    alerts: spec.alerts || [],
    // Only the bucket name, not the equipment selectors: the renderer needs a
    // label for a legacy cached entry that arrived as a bare list, and has no
    // business reading the page again.
    equipment: { fallback_category: (spec.equipment || {}).fallback_category || null },
  };
}

// ── messages ────────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "KRIKO_INLINE_AUDIT" && request.url === location.href) {
    annotateListing(request.audit); return;
  }
  // Firefox has no session storage in a content script, so the worker forwards
  // the live result here instead (background.js, `IS_FIREFOX`). Chrome uses
  // the storage change below and never takes this branch.
  if (request.type === "KRIKO_SESSION_UPDATE") {
    if (request.url === location.href && request.result) applyRiskPillEntry(request.result);
    return;
  }
  if (request.type === "GET_SCRAPE") {
    // Always an answer. A handler that throws sends nothing, and the worker
    // could then only say it was unable to read the page, with no reason.
    try {
      sendResponse({ ok: true,
        payload: buildScrape(request.labels, request.panel, request.explore === true) });
    } catch (error) {
      sendResponse({ ok: false, error: (error && error.message) || String(error) });
    }
    return;
  }

  if (request.type === "GET_CART") {
    try {
      sendResponse({ ok: true, ...readCart() });
    } catch (error) {
      sendResponse({ ok: false, error: (error && error.message) || String(error) });
    }
    return;
  }

  if (request.type === "TRIGGER_ANALYSIS") {
    chrome.runtime.sendMessage(
      { type: "ANALYZE", payload: { url: window.location.href } },
      (response) => sendResponse(response)
    );
    return true; // async
  }
});

// The two pieces of state the pill follows: the answer this page's automatic
// run wrote (session, keyed by the address) and the reader's option (local).
// One listener rather than a poll: a pill that appeared a second late would be
// the same as a pill the reader had to ask for.
try {
  chrome.storage?.onChanged?.addListener?.((changes, area) => {
    if (area === "local") {
      if (!(RISK_PILL_KEY in changes)) return;
      riskPillEnabled = changes[RISK_PILL_KEY].newValue !== false;
      paintRiskPill();
      return;
    }
    if (area !== "session") return;
    const key = RISK_RESULT_PREFIX + location.href;
    if (!(key in changes)) return;
    applyRiskPillEntry(changes[key].newValue || null);
  });
} catch (_) {
  // No change feed here: one read at load still fills a page that already has
  // an answer, and the forwarded message above covers Firefox.
}

// ── auto-trigger ────────────────────────────────────────────────────────
//
// Which sites are worth scraping is the installed packs' answer, not this
// file's. The background worker holds the adapter list; here we only report
// that a page finished loading and let it decide.
// A shop that changes page with the History API loads nothing: the address changes and the
// panel stayed on the first product. The Navigation API tells this isolated world about it
// (a patched `pushState` would not: the page's calls never reach this copy).
(function followNavigation() {
  let last = window.location.href;
  let pending = 0;
  const changed = () => {
    if (window.location.href === last) return;
    last = window.location.href;
    clearTimeout(pending);
    // The page's own router is still drawing the new product: let it finish.
    pending = setTimeout(() => {
      clearListingAnnotations();
      document.querySelectorAll("[data-kriko-quick],[data-kriko-summary]").forEach((node) => node.remove());
      // The address changed, so the answer did too. The old pill is removed
      // now; the new page's result arrives from the run `PAGE_LOADED` starts.
      riskPillEntry = null;
      removeRiskPill();
      refreshRiskPill();
      chrome.runtime.sendMessage({
        type: "PAGE_LOADED",
        payload: { url: window.location.href, host: window.location.hostname },
      });
      annotateResults();
      detectQuickProduct();
    }, 600);
  };
  if (window.navigation && window.navigation.addEventListener) {
    window.navigation.addEventListener("navigatesuccess", changed);
  }
  window.addEventListener("popstate", changed);
  window.addEventListener("hashchange", changed);
})();

(function autoTrigger() {
  // extension-13 (B145 audit): this file only runs at document_idle, so the
  // page is already settled by the time we get here — the 1.5s wait on top
  // of that was pure added latency, pushing the automatic answer past the
  // "under 2s" promise the panel makes. A short tick (not zero) still lets
  // the DOM finish painting before content.js starts reading it.
  setTimeout(() => {
    // A page reloaded onto an answer the session still holds gets its pill
    // before the automatic run is asked anything. The read is local storage,
    // not a request.
    refreshRiskPill();
    chrome.runtime.sendMessage({
      type: "PAGE_LOADED",
      payload: { url: window.location.href, host: window.location.hostname },
    });
    annotateResults();
    detectQuickProduct();
  }, 150);
})();

// Lazy-loaded result cards and asynchronously rendered product headings.
// Kriko's own decorations are excluded, so they never trigger another scan.
(function followProductRendering() {
  if (!document.body) return;
  let pending;
  const observer = new MutationObserver((records) => {
    const changed = records.some((record) => {
      // A title that changes in place is a new title even though no element
      // was added: a shop's router may write the product name into the same
      // node. Only a heading counts, so prices ticking elsewhere stay quiet.
      if (record.type === "characterData") {
        const parent = record.target.parentElement;
        return Boolean(parent && !parent.closest("[data-kriko-pill]")
          && parent.matches("h1,h2,h3"));
      }
      return [...record.addedNodes].some((node) =>
        node.nodeType === 1 && !node.closest("[data-kriko-quick],[data-kriko-summary],[data-kriko-risk],[data-kriko-claim],[data-kriko-fit],[data-kriko-pill]")
        && (node.matches("h1,h2,h3,img,[itemprop='price'],[class*='price' i]")
            || node.querySelector("h1,h2,h3,img,[itemprop='price'],[class*='price' i]")));
    });
    if (!changed) return;
    clearTimeout(pending);
    // The heading was re-rendered (a site's own router, a lazy title): the
    // pill is re-hung on the heading that is there now, never duplicated.
    pending = setTimeout(() => { annotateResults(); detectQuickProduct(); paintRiskPill(); }, 300);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
})();
