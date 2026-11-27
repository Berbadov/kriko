// End-to-end standalone extension worker flows without a local server.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { loadBackground, send } = require("./background_harness.js");

const ROOT = path.join(__dirname, "..");
const SAMPLE_PACK = fs.readFileSync(path.join(__dirname, "fixtures", "sample.kpack"));

function installMemoryIndexedDB(sandbox) {
  const stores = new Map();
  const makeReq = (fn) => {
    const req = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
    queueMicrotask(() => {
      try {
        req.result = fn(req);
        if (typeof req.onsuccess === "function") req.onsuccess({ target: req });
      } catch (err) {
        req.error = err;
        if (typeof req.onerror === "function") req.onerror({ target: req });
      }
    });
    return req;
  };
  const db = {
    objectStoreNames: { contains: (name) => stores.has(name) },
    createObjectStore(name) {
      const m = new Map();
      stores.set(name, m);
      return m;
    },
    transaction(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const map = stores.get(name);
      const tx = { oncomplete: null, onerror: null };
      const finish = () => queueMicrotask(() => { if (typeof tx.oncomplete === "function") tx.oncomplete(); });
      return Object.assign(tx, {
        objectStore() {
          return {
            get: (key) => makeReq(() => map.get(key)),
            getAll: () => makeReq(() => Array.from(map.values())),
            put: (val, key) => makeReq(() => {
              const k = key === undefined ? val?.pack_id : key;
              map.set(k, val);
              finish();
              return k;
            }),
            delete: (key) => makeReq(() => {
              map.delete(key);
              finish();
            }),
          };
        },
      });
    },
  };
  sandbox.indexedDB = {
    open() {
      const req = { result: db, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => {
        if (typeof req.onupgradeneeded === "function") req.onupgradeneeded({ target: req });
        if (typeof req.onsuccess === "function") req.onsuccess({ target: req });
      });
      return req;
    },
  };
}

function loadStandalone(extra = {}) {
  const h = loadBackground({ offline: true, ...extra });
  h.sandbox.TextDecoder = TextDecoder;
  h.sandbox.TextEncoder = TextEncoder;
  h.sandbox.DataView = DataView;
  h.sandbox.Uint8Array = Uint8Array;
  h.sandbox.crypto = globalThis.crypto;
  installMemoryIndexedDB(h.sandbox);
  for (const file of ["offline/sqlite.js", "offline/catalog.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), "utf8"), h.sandbox, { filename: file });
  }
  return h;
}

test("standalone worker imports a .kpack, turns ready, answers untyped PAGE_LOADED, searches, views subjects, and diagnoses", async () => {
  const pageUrl = "https://shop.example/product/northstar-x200";
  const h = loadStandalone({
    tabResponses: {
      GET_SCRAPE: {
        ok: true,
        payload: {
          url: pageUrl,
          title: "Northstar Kettle X200 | Shop",
          product: { typed: false, name: "Northstar Kettle X200", brand: "Northstar", model: "X200" },
          fields: { brand: "Northstar", model: "X200" },
        },
      },
    },
  });

  const imported = await send(h, {
    type: "OFFLINE_IMPORT",
    payload: { filename: "kettles.kpack", bytes: Array.from(SAMPLE_PACK) },
  });
  assert.equal(imported.ok, true);
  assert.ok(imported.pack.pack_id);
  assert.equal(imported.packs.length, 1);

  await h.alarmListeners.find((fn) => fn.length >= 1)({ name: "kriko-connection" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(h.state.toolbarIcon[16], "assets/icons/icon-16.png");
  assert.match(h.state.toolbarTitle, /catalog ready/i);

  const pageAck = await new Promise((resolve, reject) => {
    const sender = { tab: { id: 1, url: pageUrl } };
    for (const fn of h.messageListeners) {
      const res = fn({
        type: "PAGE_LOADED",
        payload: {
          url: pageUrl,
          title: "Northstar Kettle X200 | Shop",
          product: { typed: false, name: "Northstar Kettle X200", brand: "Northstar", model: "X200" },
        },
      }, sender, resolve);
      if (res === true) return;
    }
    reject(new Error("PAGE_LOADED not handled"));
  });
  assert.equal(pageAck.ok, true);
  await new Promise((r) => setTimeout(r, 30));
  const stored = h.state.session[`kriko_result_${pageUrl}`];
  assert.ok(stored && stored.ok, "untyped PAGE_LOADED resolves from installed catalog");
  assert.equal(stored.result.offline, true);
  assert.equal(stored.result.verdict, "recognised");
  assert.equal(stored.result.claims.length, 2);

  const searched = await send(h, { type: "SEARCH", payload: { q: "northstar" } });
  assert.equal(searched.ok, true);
  assert.equal(searched.offline, true);
  assert.ok(searched.items.length >= 1);
  assert.equal(searched.items[0].offline, true);

  const viewed = await send(h, {
    type: "VIEW_OFFLINE_SUBJECT",
    payload: { pack_id: searched.items[0].pack_id, subject_id: searched.items[0].subject_id },
  });
  assert.equal(viewed.ok, true);
  assert.equal(viewed.result.verdict, "recognised");
  assert.equal(viewed.result.claims.length, 2);

  const diag = await send(h, {
    type: "DIAGNOSE_IDENTITY",
    payload: { url: pageUrl, title: "Northstar Kettle X200", fields: { model: "X200" } },
  });
  assert.equal(diag.ok, true);
  assert.equal(diag.diagnosis.outcome.method, "offline_catalog");
  assert.ok(diag.diagnosis.considered.length >= 1);
});

test("context menu quick scan resolves from installed offline catalog when engine is down", async () => {
  const h = loadStandalone();
  await send(h, {
    type: "OFFLINE_IMPORT",
    payload: { filename: "kettles.kpack", bytes: Array.from(SAMPLE_PACK) },
  });
  const menuHandler = h.sandbox.chrome.contextMenus?.onClicked?._listeners?.[0];
  if (!menuHandler) return;
  const tabUrl = "https://other.example/p/1";
  await menuHandler({ menuItemId: "kriko-quick-scan", selectionText: "Northstar Kettle X200" }, { id: 7, url: tabUrl });
  await new Promise((r) => setTimeout(r, 30));
  const stored = h.state.session[`kriko_result_${tabUrl}`];
  assert.ok(stored && stored.ok);
  assert.equal(stored.offline, true);
  assert.equal(stored.result.claims.length, 2);
});
