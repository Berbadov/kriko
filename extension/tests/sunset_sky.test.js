// The dithered sunset sky background shader and standalone panel UI behavior.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const { loadPanel } = require("./hover_lite_harness.js");

const SKY_JS = fs.readFileSync(path.join(__dirname, "..", "hover_lite", "sunset_sky.js"), "utf8");

function makeMockCanvas() {
  let lastImage = null;
  const ctx = {
    createImageData(w, h) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
    putImageData(img) {
      lastImage = img;
    },
  };
  return {
    width: 0,
    height: 0,
    getContext(kind) { return kind === "2d" ? ctx : null; },
    lastImage: () => lastImage,
  };
}

function uniqueColors(img) {
  const set = new Set();
  for (let i = 0; i < img.data.length; i += 4) {
    set.add(`${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`);
  }
  return set;
}

test("sunset_sky renders multi-band Bayer dithered sky in dark and light themes and stops cleanly", () => {
  const dom = new JSDOM("<!doctype html><body></body>");
  let intervalMs = null;
  let cleared = 0;
  const sandbox = {
    window: dom.window,
    document: dom.window.document,
    performance: { now: () => 1000 },
    Math,
    Uint8ClampedArray,
    Float32Array,
    setInterval(fn, ms) { intervalMs = ms; return 42; },
    clearInterval() { cleared += 1; },
  };
  vm.createContext(sandbox);
  vm.runInContext(SKY_JS, sandbox, { filename: "sunset_sky.js" });

  let theme = "light";
  const canvas = makeMockCanvas();
  const handle = dom.window.__KrikoSunsetSky.mountSunsetSky(canvas, {
    getTheme: () => theme,
    getMotion: () => "standard",
    reducedMotion: () => false,
  });

  assert.equal(canvas.width, 200);
  assert.equal(canvas.height, 280);
  assert.ok(intervalMs > 0);
  const lightColors = uniqueColors(canvas.lastImage());
  assert.ok(lightColors.size >= 4, "light sunset palette dithers multiple sky and cloud stops");

  theme = "dark";
  handle.repaint();
  const darkColors = uniqueColors(canvas.lastImage());
  assert.notDeepEqual([...darkColors].sort(), [...lightColors].sort(), "theme change repaints with dark sunset palette");

  handle.destroy();
  assert.ok(cleared >= 1, "destroy clears the animation interval");
});

test("sunset_sky skips animation loop when reduced motion is requested", () => {
  const dom = new JSDOM("<!doctype html><body></body>");
  let scheduled = 0;
  const sandbox = {
    window: dom.window,
    document: dom.window.document,
    performance: { now: () => 1000 },
    Math,
    Uint8ClampedArray,
    Float32Array,
    setInterval() { scheduled += 1; return 1; },
    clearInterval() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(SKY_JS, sandbox, { filename: "sunset_sky.js" });

  const canvas = makeMockCanvas();
  const handle = dom.window.__KrikoSunsetSky.mountSunsetSky(canvas, {
    getTheme: () => "dark",
    getMotion: () => "calm",
    reducedMotion: () => true,
  });
  assert.equal(scheduled, 0);
  assert.ok(canvas.lastImage(), "first static frame still paints");
  handle.destroy();
});

test("panel mounts the sunset sky canvas, hides Open side by side for local compare, and opens offline search hits in-panel", async () => {
  const OFFLINE_SUBJECT = {
    lookup_id: "offline-1",
    offline: true,
    coverage: "RISKS_FOUND",
    verdict: "recognised",
    identity: { brand: "Northstar", model: "X200" },
    claims: [{ claim_id: "c1", pack_id: "org.example.kettles", title: "Lid seal wears", severity: "high", strength: "documented", domain: "seals", sources: [] }],
    packs: [{ pack_id: "org.example.kettles", version: "1.0.0" }],
  };
  const p = loadPanel({
    analyzeResponse: { ok: true, offline: true, result: OFFLINE_SUBJECT },
    searchResponse: {
      ok: true,
      offline: true,
      items: [{ pack_id: "org.example.kettles", subject_id: "s1", label: "Northstar Kettle X200", identity: { model: "X200" }, claims: 2, offline: true }],
    },
    workerResponse: (msg) => {
      if (msg.type === "COMPARE_LIST") {
        return {
          ok: true,
          local: true,
          max: 8,
          items: [{ queue_id: "q1", url: "https://shop.example/a", name: "Kettle A", severities: ["high"] }],
        };
      }
      if (msg.type === "VIEW_OFFLINE_SUBJECT") {
        return { ok: true, result: OFFLINE_SUBJECT };
      }
      return { ok: true };
    },
  });
  p.openPanel();
  assert.ok(p.shadow().querySelector("canvas.lite-sunset-sky"), "panel shell includes sunset sky canvas");

  p.deliverEntry({ ok: true, offline: true, result: OFFLINE_SUBJECT });
  await new Promise((r) => setImmediate(r));
  p.click(".lite-compare-toggle");
  const openBtn = p.shadow().querySelector(".lite-cmp-open");
  assert.equal(openBtn.hidden, true, "local compare hides desktop-only Open side by side button");

  p.click(".lite-btn-search");
  p.type(".lite-search-field", "northstar");
  p.flushTimers();
  p.click(".lite-search-hit");
  assert.equal(p.pipeline(), "result");
  assert.match(p.claims().textContent, /Lid seal wears/);
});
