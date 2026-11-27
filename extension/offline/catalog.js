/* The offline catalog: Kriko's standalone knowledge engine in the browser.
 *
 * Reads verified `.kpack` SQLite files stored in IndexedDB (`offline/sqlite.js`),
 * resolves products from the page's title, structured data and scraped fields,
 * searches across installed packs, and returns full product dossiers — with
 * zero desktop app required.
 *
 * Storage is IndexedDB, one record per pack, because a catalog is megabytes of
 * data and `storage.local` is a few. The index of installed packs is a small
 * record in `storage.local`, so the options page can list what is there
 * without opening the database.
 */
(function (root) {
  "use strict";

  const RELEASE_INDEX = "https://github.com/Berbadov/kriko/releases/latest/download/packs.json";
  const CATALOG_KEY = "krikoOfflineCatalogs";
  const ENABLED_KEY = "krikoOfflineEnabled";
  const DB_NAME = "kriko-offline";
  const DB_VERSION = 1;
  const STORE = "packs";
  const MAX_PACK_BYTES = 32 * 1024 * 1024;
  //: A long claim body is worth keeping; a whole book is not.
  const CLAIM_BODY_CHARS = 1200;
  const CLAIMS_PER_ANSWER = 25;
  const TABLES = [
    "packs", "subjects", "subject_aliases", "attributes",
    "relations", "terms", "term_aliases", "claims",
    "claim_text", "sources", "evidence",
  ];

  function fold(text) {
    return String(text == null ? "" : text)
      .replace(/\u0131/g, "i")
      .replace(/\u0130/g, "i")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function tokensOf(text) {
    return fold(text).split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  }

  /* Boundary-aware match so short codes ("x5", "2.0", "air") do not fire inside
   * unrelated words ("airbag", "2024", "x500"). */
  function hasTerm(haystack, needle) {
    if (!haystack || !needle) return false;
    if (haystack === needle) return true;
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needle)}(?:$|[^a-z0-9])`);
    return re.test(haystack);
  }

  function parseMatchRule(raw) {
    if (!raw || typeof raw !== "string") return {};
    const trimmed = raw.trim();
    if (!trimmed || trimmed === "{}") return {};
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch (_) {
        // YAML-formatted JSON falls through below.
      }
    }
    const out = {};
    for (const line of trimmed.split(/\r?\n/)) {
      const m = /^\s*([a-z0-9_]+)\s*:\s*(.+?)\s*$/i.exec(line);
      if (!m) continue;
      const val = m[2].replace(/^['"]|['"]$/g, "");
      if (val === "true") out[m[1]] = true;
      else if (val === "false") out[m[1]] = false;
      else if (/^-?\d+(?:\.\d+)?$/.test(val)) out[m[1]] = Number(val);
      else out[m[1]] = val;
    }
    return out;
  }

  async function sha256Hex(bytes) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /* Turn the rows of one `.kpack` into the indexed catalog the lookup needs. */
  function buildCatalog(tables, meta = {}) {
    const rows = (name) => (Array.isArray(tables[name]) ? tables[name] : []);
    const packs = rows("packs");
    const pack = packs[0] || {};
    const claimText = new Map();
    for (const row of rows("claim_text")) {
      // columns: claim_id, pack_id, lang, title, body, advice
      const key = `${row[0]}\u0000${row[1]}`;
      const lang = String(row[2] || "");
      if (!claimText.has(key) || lang === "en") {
        claimText.set(key, { title: String(row[3] || ""), body: String(row[4] || ""), advice: String(row[5] || "") });
      }
    }
    const sources = new Map(rows("sources").map((row) => [String(row[0]), row]));
    const evidence = new Map();
    for (const row of rows("evidence")) {
      // columns: evidence_id, pack_id, claim_id, source_id, quote, locator, stance, independent
      const key = `${row[2]}\u0000${row[1]}`;
      if (!evidence.has(key)) evidence.set(key, []);
      evidence.get(key).push(row);
    }
    const aliases = {};
    for (const row of rows("subject_aliases")) {
      // columns: subject_id, pack_id, alias, lang, tier
      const sid = String(row[0]);
      const alias = String(row[2] || "").trim();
      if (!sid || !alias) continue;
      if (!aliases[sid]) aliases[sid] = [];
      aliases[sid].push({ alias, tier: String(row[4] || "attribution_safe") });
    }
    const terms = {};
    for (const row of rows("terms")) {
      // columns: term_id, pack_id, role, datatype, unit, parent_id, label_json, match_json
      const tid = String(row[0] || "");
      if (!tid) continue;
      const rules = parseMatchRule(String(row[7] || ""));
      terms[tid] = {
        role: String(row[2] || "attribute"),
        datatype: String(row[3] || "text"),
        unit: String(row[4] || ""),
        required: Boolean(rules.required),
        weight: Number(rules.weight) > 0 ? Number(rules.weight) : 1.0,
      };
    }
    const termAliases = {};
    for (const row of rows("term_aliases")) {
      // columns: term_id, pack_id, alias, lang
      const tid = String(row[0] || "");
      const alias = fold(row[2] || "");
      if (tid && alias) termAliases[alias] = tid;
    }

    return {
      pack_id: String(pack[0] || meta.pack_id || ""),
      name: String(pack[1] || meta.name || ""),
      version: String(pack[2] || meta.version || ""),
      content_digest: String(pack[8] || meta.content_digest || ""),
      sha256: meta.sha256 || "",
      installed_at: new Date().toISOString(),
      subjects: rows("subjects").map((row) => ({
        subject_id: String(row[0]), pack_id: String(row[1]), kind: String(row[2]), label: String(row[3]),
      })),
      aliases,
      terms,
      term_aliases: termAliases,
      attributes: rows("attributes").map((row) => ({
        pack_id: String(row[1]), subject_id: String(row[2]), key: String(row[3]),
        value: String(row[4] || ""), is_identity: Number(row[9] || 0) === 1,
      })),
      relations: rows("relations").map((row) => ({
        subject_id: String(row[2]), predicate: String(row[3]), object_id: String(row[4]),
      })),
      claims: rows("claims").map((row) => ({
        claim_id: String(row[0]), pack_id: String(row[1]), subject_id: String(row[2]),
        kind: String(row[3]), domain: String(row[4]), severity: String(row[5]),
        component: String(row[8] || ""),
        author_confidence: typeof row[10] === "number" ? row[10] : null,
      })),
      texts: Object.fromEntries([...claimText.entries()].map(([key, value]) => [key, {
        title: value.title,
        body: String(value.body || "").slice(0, CLAIM_BODY_CHARS),
        advice: String(value.advice || "").slice(0, CLAIM_BODY_CHARS),
      }])),
      sources: Object.fromEntries([...sources.entries()].map(([id, row]) => [id, {
        url: String(row[2] || ""), domain: String(row[3] || ""), title: String(row[5] || ""),
        tier: String(row[10] || "unknown"),
      }])),
      evidence: Object.fromEntries([...evidence.entries()].map(([key, list]) => [key, list.slice(0, 3).map((row) => ({
        source_id: String(row[3]), quote: String(row[4] || "").slice(0, 400), stance: String(row[6] || "supports"),
      }))])),
    };
  }

  function _normalizeFields(scrape, catalog) {
    const rawFields = (scrape && scrape.fields) || {};
    const aliases = (catalog && catalog.term_aliases) || {};
    const byKey = new Map();
    const allValues = [];
    for (const [rawKey, rawVal] of Object.entries(rawFields)) {
      const value = fold(rawVal);
      if (!value) continue;
      allValues.push(value);
      const bareKey = fold(String(rawKey).replace(/^ld:/i, ""));
      const canonical = aliases[bareKey] || bareKey;
      if (!byKey.has(canonical)) byKey.set(canonical, []);
      byKey.get(canonical).push(value);
    }
    return { byKey, allValues };
  }

  /* Score a subject against the scraped page's title, product name, fields,
   * and secondary description/URL text. */
  function scoreSubject(subject, bySubject, catalog, surface, claimCount) {
    const identity = bySubject.get(subject.subject_id) || [];
    const terms = catalog.terms || {};
    const subjectAliases = (catalog.aliases && catalog.aliases[subject.subject_id]) || [];

    const primaryText = surface.primary;
    const fieldText = surface.fieldsText;
    const fullText = surface.full;

    let totalWeight = 0;
    let matchedWeight = 0;
    let matchedCount = 0;
    let strongFieldHits = 0;
    const values = [];
    const keysTrace = [];

    for (const attribute of identity) {
      const value = fold(attribute.value);
      if (value.length < 2) continue;
      const term = terms[attribute.key] || {};
      const weight = Number(term.weight) > 0 ? Number(term.weight) : 1.0;
      totalWeight += weight;

      const fieldCandidates = surface.fieldsByKey.get(attribute.key) || [];
      const exactKeyHit = fieldCandidates.some((fv) => fv === value || hasTerm(fv, value));
      const inFields = hasTerm(fieldText, value);
      const inPrimary = hasTerm(primaryText, value);
      // Short values (< 4 chars) only count if they appear in structured fields or title.
      const inSecondary = value.length >= 4 && hasTerm(fullText, value);

      if (exactKeyHit || inFields || inPrimary || inSecondary) {
        matchedCount += 1;
        const quality = exactKeyHit ? 1.0 : (inFields || inPrimary ? 0.92 : 0.65);
        matchedWeight += weight * quality;
        if (exactKeyHit || inFields || value.length >= 5) strongFieldHits += 1;
        values.push({ key: attribute.key, value: attribute.value });
        keysTrace.push({ key: attribute.key, how: exactKeyHit ? "exact" : "matched", supplied: value, held: attribute.value });
      } else {
        keysTrace.push({ key: attribute.key, how: "absent", supplied: "", held: attribute.value });
      }
    }

    // Check display label and attribution_safe / search_name aliases.
    const nameCandidates = [subject.label, ...subjectAliases
      .filter((a) => a.tier !== "search_only")
      .map((a) => a.alias)];

    let bestNameBoost = 0;
    let nameMatched = false;
    for (const rawName of nameCandidates) {
      const name = fold(rawName);
      if (name.length < 3) continue;
      if (hasTerm(primaryText, name)) {
        bestNameBoost = Math.max(bestNameBoost, 0.32);
        nameMatched = true;
        break;
      }
      const tokens = tokensOf(name);
      if (tokens.length >= 2) {
        const hits = tokens.filter((t) => hasTerm(primaryText, t)).length;
        if (hits === tokens.length) {
          bestNameBoost = Math.max(bestNameBoost, 0.25);
          nameMatched = true;
        } else if (hits >= 2 && hits / tokens.length >= 0.66) {
          bestNameBoost = Math.max(bestNameBoost, 0.14);
        }
      }
    }

    if (!matchedCount && !nameMatched) {
      return { score: 0, matched: [], keys: [] };
    }

    // Guard against weak single short-attribute hits (e.g. a 3-char value alone).
    if (matchedCount === 1 && !nameMatched && strongFieldHits === 0) {
      return { score: 0, matched: [], keys: [] };
    }

    const attrRatio = totalWeight > 0 ? matchedWeight / totalWeight : 0;
    // Prefer product/variant subjects over standalone component subjects when both exist.
    const isProduct = subject.kind === "product" || subject.kind === "variant" || identity.length > 0;
    const kindBonus = isProduct ? 0.05 : 0;
    const claimBonus = claimCount ? 0.05 : 0;

    let score = attrRatio * 0.72 + bestNameBoost + kindBonus + claimBonus;
    // A strong multi-token name match with at least one attribute (or no identity attrs)
    // reaches recognised range; a single short attribute alone stays lower.
    if (matchedCount === 1 && identity.length === 1 && !nameMatched && values[0].value.length < 5) {
      score = Math.min(score, 0.55);
    }
    score = Math.min(1, Math.max(0, score));
    return { score, matched: values, keys: keysTrace, isProduct, nameMatched };
  }

  function _buildSurface(scrape, catalog) {
    const fields = _normalizeFields(scrape, catalog);
    const title = fold(scrape && scrape.title);
    const productName = fold(scrape && scrape.product && scrape.product.name);
    const fieldsText = fields.allValues.join(" \u00b7 ");
    const primary = [title, productName, fieldsText].filter(Boolean).join(" \u00b7 ");
    const full = [primary, fold(scrape && scrape.description), fold(scrape && scrape.url)].filter(Boolean).join(" \u00b7 ");
    return { primary, fieldsText, full, fieldsByKey: fields.byKey };
  }

  function _subjectDossier(catalog, subject, matched, score, considered = [], verdict = "recognised") {
    const subjectMap = new Map((catalog.subjects || []).map((s) => [s.subject_id, s]));
    const relatedIds = new Set([subject.subject_id]);
    for (const relation of catalog.relations || []) {
      if (relation.predicate !== "part_of") continue;
      if (relation.subject_id === subject.subject_id) relatedIds.add(relation.object_id);
      else if (relation.object_id === subject.subject_id) relatedIds.add(relation.subject_id);
    }
    const claims = (catalog.claims || [])
      .filter((claim) => relatedIds.has(claim.subject_id))
      .sort((a, b) => {
        const sev = severityRank(b.severity) - severityRank(a.severity);
        if (sev !== 0) return sev;
        const aProofs = ((catalog.evidence || {})[`${a.claim_id}\u0000${a.pack_id}`] || []).length;
        const bProofs = ((catalog.evidence || {})[`${b.claim_id}\u0000${b.pack_id}`] || []).length;
        return bProofs - aProofs;
      })
      .slice(0, CLAIMS_PER_ANSWER)
      .map((claim) => {
        const textKey = `${claim.claim_id}\u0000${claim.pack_id}`;
        const text = (catalog.texts || {})[textKey] || { title: "", body: "", advice: "" };
        const proofs = (catalog.evidence || {})[textKey] || [];
        const claimSubject = subjectMap.get(claim.subject_id);
        return {
          claim_id: claim.claim_id,
          pack_id: claim.pack_id,
          subject_id: claim.subject_id,
          subject: (claimSubject && claimSubject.label) || subject.label,
          title: text.title,
          body: text.body,
          advice: text.advice,
          severity: claim.severity,
          domain: claim.domain,
          sources: proofs.map((proof) => {
            const source = (catalog.sources || {})[proof.source_id] || { url: "", domain: "", tier: "unknown" };
            return { url: source.url, domain: source.domain, quote: proof.quote, tier: source.tier };
          }).filter((source) => source.url || source.quote),
          relevance: claim.author_confidence,
          disputed: proofs.some((proof) => proof.stance === "refutes"),
        };
      });

    const packs = [{ pack_id: catalog.pack_id, version: catalog.version }];
    return {
      readable: true,
      offline: true,
      coverage: claims.length ? "RISKS_FOUND" : "KNOWN_NO_CLAIMS",
      verdict,
      score: Number(score.toFixed(2)),
      method: "offline_catalog",
      considered: considered.slice(0, 3).map((c) => ({
        subject_id: c.subject.subject_id,
        label: c.subject.label,
        score: Number(c.score.toFixed(2)),
        keys: c.keys || [],
      })),
      next_step: verdict === "probably"
        ? { action: "confirm", say: "Matched partly from the page. Search by name to confirm the exact variant." }
        : verdict === "several"
          ? { action: "confirm", say: "Several variants match this page. Search by name to pick one." }
          : { action: "none", say: "" },
      identity: Object.fromEntries((matched || []).map((one) => [one.key, one.value])),
      context: {},
      context_units: {},
      subjects: [{
        subject_id: subject.subject_id,
        pack_id: subject.pack_id,
        kind: subject.kind,
        label: subject.label,
        claims: claims.length,
      }],
      claims,
      packs,
      notes: ["Answered from installed offline catalogs."],
    };
  }

  /* The catalog lookup: the best subject, its claims, and the candidates weighed. */
  function match(catalogs, scrape) {
    const candidates = [];
    for (const catalog of catalogs.length ? catalogs : []) {
      const surface = _buildSurface(scrape, catalog);
      const related = relatedClaims(catalog);
      const claimCounts = new Map();
      for (const [subjectId, list] of related) claimCounts.set(subjectId, list.length);
      const bySubject = new Map();
      for (const attribute of catalog.attributes || []) {
        if (!attribute.is_identity) continue;
        if (!bySubject.has(attribute.subject_id)) bySubject.set(attribute.subject_id, []);
        bySubject.get(attribute.subject_id).push(attribute);
      }
      for (const subject of catalog.subjects || []) {
        const got = scoreSubject(subject, bySubject, catalog, surface, claimCounts.get(subject.subject_id));
        if (got.score >= 0.34) {
          candidates.push({ ...got, subject, catalog, claimsCount: claimCounts.get(subject.subject_id) || 0 });
        }
      }
    }

    candidates.sort((a, b) => {
      if (Math.abs(b.score - a.score) > 0.02) return b.score - a.score;
      if (b.isProduct !== a.isProduct) return b.isProduct ? 1 : -1;
      return b.claimsCount - a.claimsCount;
    });

    const best = candidates[0] || null;
    if (!best) {
      return {
        readable: false, reason: "unknown_product", coverage: "UNKNOWN_PRODUCT",
        product: scrape && scrape.product ? scrape.product : {},
        claims: [], identity: {}, context: {}, subjects: [], packs: [],
      };
    }

    const runnerUp = candidates[1] || null;
    let verdict = best.score >= 0.72 ? "recognised" : "probably";
    if (runnerUp && runnerUp.subject.subject_id !== best.subject.subject_id
        && best.score - runnerUp.score < 0.04 && runnerUp.score >= 0.55) {
      verdict = "several";
    }
    return _subjectDossier(best.catalog, best.subject, best.matched, best.score, candidates, verdict);
  }

  /* Search across installed catalogs by subject label, aliases, and identity values. */
  function searchCatalogs(catalogs, query, limit = 12) {
    const q = fold(query);
    const qTokens = tokensOf(query);
    if (q.length < 2) return [];
    const hits = [];

    for (const catalog of catalogs || []) {
      const related = relatedClaims(catalog);
      const bySubject = new Map();
      for (const attribute of catalog.attributes || []) {
        if (!attribute.is_identity) continue;
        if (!bySubject.has(attribute.subject_id)) bySubject.set(attribute.subject_id, []);
        bySubject.get(attribute.subject_id).push(attribute);
      }
      for (const subject of catalog.subjects || []) {
        const attrs = bySubject.get(subject.subject_id) || [];
        const aliasRows = (catalog.aliases && catalog.aliases[subject.subject_id]) || [];
        const label = fold(subject.label);
        const hay = [
          label,
          ...aliasRows.map((a) => fold(a.alias)),
          ...attrs.map((a) => fold(a.value)),
        ].join(" \u00b7 ");
        if (!hay) continue;

        let score = 0;
        if (label === q) score = 100;
        else if (label.includes(q)) score = 75;
        else if (hay.includes(q)) score = 60;
        else if (qTokens.length && qTokens.every((t) => hay.includes(t))) score = 45;
        if (!score) continue;

        const claimsCount = (related.get(subject.subject_id) || []).length;
        if (subject.kind === "product" || attrs.length) score += 8;
        if (claimsCount > 0) score += 4;
        hits.push({
          score,
          claimsCount,
          item: {
            subject_id: subject.subject_id,
            pack_id: catalog.pack_id,
            label: subject.label,
            kind: subject.kind,
            identity: Object.fromEntries(attrs.map((a) => [a.key, a.value])),
            claims: claimsCount,
            offline: true,
          },
        });
      }
    }

    hits.sort((a, b) => (b.score - a.score) || (b.claimsCount - a.claimsCount));
    return hits.slice(0, limit).map((h) => h.item);
  }

  function subjectViewFromCatalogs(catalogs, packId, subjectId) {
    const catalog = (catalogs || []).find((c) => c.pack_id === packId)
      || (catalogs || []).find((c) => (c.subjects || []).some((s) => s.subject_id === subjectId));
    if (!catalog) return null;
    const subject = (catalog.subjects || []).find((s) => s.subject_id === subjectId);
    if (!subject) return null;
    const matched = (catalog.attributes || [])
      .filter((a) => a.subject_id === subjectId && a.is_identity)
      .map((a) => ({ key: a.key, value: a.value }));
    return _subjectDossier(catalog, subject, matched, 1.0, [], "recognised");
  }

  function diagnoseFromCatalogs(catalogs, scrape) {
    const result = match(catalogs, scrape);
    return {
      adapter: null,
      page: {
        identity: result.identity || {},
        unmapped_labels: Object.keys((scrape && scrape.fields) || {}).slice(0, 10),
      },
      outcome: {
        method: "offline_catalog",
        notes: result.readable ? "Matched against installed catalogs" : "No subject matched",
      },
      considered: result.considered || [],
      next_step: result.next_step || null,
    };
  }

  /* Claims on a subject and on the parts it is made of. */
  function relatedClaims(catalog) {
    const direct = new Map();
    for (const claim of catalog.claims || []) {
      if (!direct.has(claim.subject_id)) direct.set(claim.subject_id, []);
      direct.get(claim.subject_id).push(claim);
    }
    for (const subject of catalog.subjects || []) {
      const list = [...(direct.get(subject.subject_id) || [])];
      for (const relation of catalog.relations || []) {
        if (relation.predicate !== "part_of") continue;
        if (relation.subject_id === subject.subject_id) {
          list.push(...(direct.get(relation.object_id) || []));
        } else if (relation.object_id === subject.subject_id) {
          list.push(...(direct.get(relation.subject_id) || []));
        }
      }
      direct.set(subject.subject_id, list);
    }
    return direct;
  }

  function severityRank(severity) {
    return ({ critical: 5, high: 4, medium: 3, low: 2, unrated: 1 })[String(severity || "").toLowerCase()] || 0;
  }

  /* ---- storage: IndexedDB for packs, local storage for the index ---- */

  function openDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") return reject(new Error("this browser has no IndexedDB"));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "pack_id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("could not open the catalog store"));
    });
  }

  async function transact(mode, run) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result;
      try { result = run(store); } catch (error) { reject(error); return; }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error("catalog store failed"));
    });
  }

  async function putCatalog(catalog) {
    await transact("readwrite", (store) => store.put(catalog));
  }

  async function getCatalogs() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error || new Error("could not read the catalog store"));
    });
  }

  async function removeCatalog(packId) {
    await transact("readwrite", (store) => store.delete(packId));
  }

  async function index(api) {
    try {
      const got = await api.storage.local.get(CATALOG_KEY);
      return Array.isArray(got && got[CATALOG_KEY]) ? got[CATALOG_KEY] : [];
    } catch (_) {
      return [];
    }
  }

  async function writeIndex(api, rows) {
    await api.storage.local.set({ [CATALOG_KEY]: rows });
  }

  async function isEnabled(api) {
    try {
      const got = await api.storage.local.get(ENABLED_KEY);
      return !(got && got[ENABLED_KEY] === false);
    } catch (_) {
      return true;
    }
  }

  /* Import one `.kpack` byte buffer (from a download or local file picker). */
  async function installBytes(api, bytes, meta = {}) {
    const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (buf.length > MAX_PACK_BYTES) throw new Error(`Catalog is larger than ${MAX_PACK_BYTES} bytes.`);
    const digest = await sha256Hex(buf);
    if (meta.sha256 && digest !== String(meta.sha256).toLowerCase()) {
      throw new Error(`${meta.pack_id || "catalog"}: sha256 does not match the index; discarded`);
    }
    const catalog = buildCatalog(root.KrikoSqlite.read(buf, TABLES), { ...meta, sha256: digest });
    if (!catalog.pack_id) throw new Error("This file has no pack metadata.");
    await putCatalog(catalog);
    const current = (await index(api)).filter((row) => row.pack_id !== catalog.pack_id);
    const entry = {
      pack_id: catalog.pack_id,
      name: meta.name || catalog.name || catalog.pack_id,
      version: catalog.version || meta.version || "",
      sha256: digest,
      size: buf.length,
      subjects: catalog.subjects.length,
      claims: catalog.claims.length,
      installed_at: catalog.installed_at,
    };
    current.push(entry);
    await writeIndex(api, current);
    return entry;
  }

  /* Download the release index, then every catalog named by it, verifying each
   * file before it is read. A pack already at the same sha256 is kept. */
  async function refresh(api, { fetchImpl = fetch, onProgress = () => {} } = {}) {
    const indexResponse = await fetchImpl(RELEASE_INDEX, { cache: "no-store" });
    if (!indexResponse.ok) throw new Error(`catalog index: HTTP ${indexResponse.status}`);
    const listing = await indexResponse.json();
    const wanted = Array.isArray(listing.packs) ? listing.packs : [];
    const installed = new Map((await index(api)).map((row) => [row.pack_id, row]));
    const results = [];
    for (const row of wanted) {
      const known = installed.get(row.pack_id);
      if (known && known.sha256 === row.sha256 && known.version === row.version) {
        results.push({ pack_id: row.pack_id, version: row.version, state: "current" });
        continue;
      }
      if (!/^https:\/\//i.test(String(row.url || ""))) {
        throw new Error(`${row.pack_id}: the index names a non-https pack URL; discarded`);
      }
      onProgress(`Reading ${row.name || row.pack_id}\u2026`);
      const response = await fetchImpl(row.url, { cache: "no-store" });
      if (!response.ok) throw new Error(`${row.pack_id}: HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const entry = await installBytes(api, bytes, row);
      installed.set(entry.pack_id, entry);
      results.push({ pack_id: entry.pack_id, version: entry.version, state: "installed" });
    }
    return results;
  }

  async function _loadActiveCatalogs(api) {
    if (!(await isEnabled(api))) return [];
    try {
      return await getCatalogs();
    } catch (_) {
      return [];
    }
  }

  async function lookup(api, scrape) {
    const catalogs = await _loadActiveCatalogs(api);
    if (!catalogs.length) return null;
    return match(catalogs, scrape);
  }

  async function search(api, query, limit = 12) {
    const catalogs = await _loadActiveCatalogs(api);
    if (!catalogs.length) return [];
    return searchCatalogs(catalogs, query, limit);
  }

  async function subjectView(api, packId, subjectId) {
    const catalogs = await _loadActiveCatalogs(api);
    if (!catalogs.length) return null;
    return subjectViewFromCatalogs(catalogs, packId, subjectId);
  }

  async function diagnose(api, scrape) {
    const catalogs = await _loadActiveCatalogs(api);
    if (!catalogs.length) return null;
    return diagnoseFromCatalogs(catalogs, scrape);
  }

  root.KrikoOffline = {
    RELEASE_INDEX, CATALOG_KEY, ENABLED_KEY, TABLES,
    fold, sha256Hex, buildCatalog, match, searchCatalogs, subjectViewFromCatalogs, diagnoseFromCatalogs,
    index, isEnabled, installBytes, refresh, lookup, search, subjectView, diagnose,
    getCatalogs, removeCatalog, putCatalog, writeIndex,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
