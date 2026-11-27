// The extension's one setting, and no logic of its own.
//
// Every rule about what an address means lives in the service worker
// (`_normalizeBaseUrl`, and the probe that decides whether anything answered).
// This file reads a field, sends a message, and writes the reply into a
// sentence — because two places that both "know" what a valid base URL is
// eventually disagree, and the disagreement shows up as a saved setting the
// extension quietly does not use.

const form = document.getElementById("form");
const input = document.getElementById("base");
const statusEl = document.getElementById("status");
const resetButton = document.getElementById("reset");
const saveButton = document.getElementById("save");

function say(text, state) {
  statusEl.textContent = text;
  if (state) statusEl.dataset.state = state;
  else delete statusEl.dataset.state;
}

function ask(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || { ok: false, error: "No answer from the extension." });
    });
  });
}

async function load() {
  const reply = await ask({ type: "GET_API_BASE" });
  if (!reply.ok) {
    say(reply.error, "error");
    return;
  }
  input.placeholder = reply.default;
  // The *stored* value, not the effective one. Showing the default in the
  // field would make "I have not chosen" indistinguishable from "I chose the
  // default", and then emptying the field to go back would look like a no-op.
  input.value = reply.stored ?? "";
}

async function save(value) {
  saveButton.disabled = true;
  say("Saving…");
  const reply = await ask({ type: "SET_API_BASE", payload: { url: value } });
  saveButton.disabled = false;
  if (!reply.ok) {
    say(reply.error, "error");
    return;
  }
  // `stored`, so an empty field stays empty: the worker echoes back what it
  // actually kept, and it keeps nothing when the reader asked for the default.
  input.value = reply.stored ?? "";
  if (reply.reachable) {
    say(`Saved. Kriko ${reply.version || ""} answered.`.replace(/\s+/g, " "), "ok");
  } else {
    say(`Saved. Nothing answered at ${reply.base}. Start Kriko.`, "warn");
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void save(input.value);
});

resetButton.addEventListener("click", () => {
  input.value = "";
  void save("");
});

void load();

// ── the sites, and the one permission this page has to ask for ──────────
//
// Same rule as the address field: this page renders an answer it was given.
// The worker decides which sites the installed packs want, which of those the
// package already covers, and which are actually registered — see
// `syncSites` in background.js.
//
// The exception is `chrome.permissions.request`, which must be called *here*.
// Chrome requires it to happen inside a user gesture, and a gesture does not
// survive `sendMessage` — the worker cannot ask on our behalf even though it
// is the thing that knows what to ask for. So the worker supplies the list of
// origins and the click supplies the consent. The grant then fires
// `permissions.onAdded` in the worker, which re-syncs on its own; this page
// does not have to tell it to.

const sitesList = document.getElementById("sites");
const sitesStatus = document.getElementById("sites-status");
const grantButton = document.getElementById("grant");
const grantAllButton = document.getElementById("grant-all");
const recheckButton = document.getElementById("recheck");

const SITE_WORD = {
  active: "reading",
  muted: "not read",
  pending: "needs your permission",
  refused: "not usable",
};

let pendingOrigins = [];

function saySites(text, state) {
  sitesStatus.textContent = text;
  if (state) sitesStatus.dataset.state = state;
  else delete sitesStatus.dataset.state;
}

function renderSites(status) {
  sitesList.textContent = "";
  const sites = (status && status.sites) || [];
  pendingOrigins = sites
    .filter((row) => row.state === "pending" && row.pattern)
    .map((row) => row.pattern);
  // Gone, not greyed, when nothing waits: a lit-looking button with nothing
  // to allow read as a step the reader had missed.
  grantButton.disabled = pendingOrigins.length === 0;
  grantButton.hidden = pendingOrigins.length === 0;
  grantButton.textContent = pendingOrigins.length > 1
    ? `Allow ${pendingOrigins.length} pending sites`
    : "Allow the pending site";

  if (!sites.length) {
    const li = document.createElement("li");
    li.className = "empty";
    // Not an error: the packaged extension already reads the sites the packs
    // shipped with, and this list is only the ones it had to learn.
    li.textContent = status && status.error ? "Could not reach Kriko." : "No extra sites.";
    sitesList.appendChild(li);
  }

  for (const row of sites) {
    const li = document.createElement("li");
    li.dataset.state = row.state;
    const name = document.createElement("span");
    name.className = "site-name";
    name.textContent = row.site;
    const word = document.createElement("span");
    word.className = "site-state";
    word.textContent = SITE_WORD[row.state] || row.state;
    li.append(name, word);
    if (row.detail) {
      const why = document.createElement("span");
      why.className = "site-detail";
      why.textContent = row.detail;
      li.appendChild(why);
    }
    // The off switch (E7). The grant to read pages covers the whole web and
    // was all-or-nothing; this is the one site at a time the reader asked
    // for. The worker owns the decision — this only asks it and repaints.
    if (row.pattern) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "site-mute quiet";
      const muted = row.state === "muted";
      toggle.textContent = muted ? "Read this site" : "Stop reading";
      toggle.addEventListener("click", () => { void setMuted(row.site, !muted); });
      li.appendChild(toggle);
    }
    sitesList.appendChild(li);
  }

  if (status && status.error) {
    saySites(
      status.code === "APP_NOT_RUNNING"
        ? "Kriko is not running. Start it, then check again."
        : status.error,
      "warn");
  } else if (status) {
    saySites("", null);
  }
}

async function loadSites(fresh) {
  recheckButton.disabled = true;
  if (fresh) saySites("Asking Kriko…");
  const reply = await ask({ type: fresh ? "KRIKO_SYNC_SITES" : "KRIKO_SITE_STATUS" });
  recheckButton.disabled = false;
  if (!reply.ok) {
    saySites(reply.error, "error");
    return;
  }
  renderSites(reply.status);
}

grantButton.addEventListener("click", () => {
  // Nothing to do if the list is empty, and nothing to do if the reader says
  // no — a refused prompt leaves the site pending, which is the honest state.
  if (!pendingOrigins.length) return;
  chrome.permissions.request({ origins: pendingOrigins }, (granted) => {
    if (chrome.runtime.lastError) {
      saySites(chrome.runtime.lastError.message, "error");
      return;
    }
    if (!granted) {
      saySites("Permission refused.", "warn");
      return;
    }
    // The worker's own `permissions.onAdded` does the registering; this only
    // needs to show the result, which is why it re-reads rather than acts.
    void loadSites(true);
  });
});

recheckButton.addEventListener("click", () => { void loadSites(true); });

function syncGrantAllButton() {
  if (!grantAllButton) return;
  if (!chrome.permissions || !chrome.permissions.contains) {
    grantAllButton.hidden = true;
    return;
  }
  try {
    chrome.permissions.contains({ origins: ["https://*/*"] }, (has) => {
      void chrome.runtime.lastError;
      grantAllButton.hidden = Boolean(has);
    });
  } catch (_) {
    grantAllButton.hidden = true;
  }
}

if (grantAllButton) {
  syncGrantAllButton();
  grantAllButton.addEventListener("click", () => {
    if (!chrome.permissions || !chrome.permissions.request) return;
    chrome.permissions.request({ origins: ["https://*/*"] }, (granted) => {
      if (chrome.runtime.lastError) {
        saySites(chrome.runtime.lastError.message, "error");
        return;
      }
      syncGrantAllButton();
      if (!granted) {
        saySites("Permission refused.", "warn");
        return;
      }
      saySites("Ready to read all product pages.", "ok");
      void loadSites(true);
    });
  });
}

async function setMuted(site, muted) {
  saySites(muted ? `Stopping ${site}…` : `Reading ${site} again…`);
  const reply = await ask({ type: "KRIKO_SET_MUTED", payload: { site, muted } });
  if (!reply.ok) {
    saySites(reply.error, "error");
    return;
  }
  renderSites(reply.status);
  saySites(muted ? `${site} is off.` : `${site} is on.`, muted ? "warn" : "ok");
}

void loadSites(false).then(() => { void showStep(); });

// ── what Kriko kept, and the reader's way to be rid of it (E7) ─────────
//
// Same rule again: the worker holds the counts, this page renders them. They
// are counts and never addresses — a page that showed the reader their own
// history back would be the record this exists to make avoidable.

const keptCounts = document.getElementById("kept-counts");
const keptStatus = document.getElementById("kept-status");

const KEPT_WORD = {
  answers: ["saved answer", "saved answers"],
  pages: ["page", "pages"],
  intents: ["retry id", "retry ids"],
  sites: ["site in the last check", "sites in the last check"],
};

function renderKept(kept) {
  if (!keptCounts) return;
  const parts = [];
  for (const key of ["answers", "pages", "intents", "sites"]) {
    const count = Number(kept && kept[key]) || 0;
    if (count) parts.push(`${count} ${KEPT_WORD[key][count === 1 ? 0 : 1]}`);
  }
  keptCounts.textContent = parts.length
    ? `Kept now: ${parts.join(", ")}.`
    : "Nothing saved.";
  // A cache that stopped working is something the reader can be told about
  // here rather than in a console warning nobody reads.
  if (kept && kept.trouble && keptStatus && !keptStatus.textContent) {
    keptStatus.textContent = "Storage is full. Answers are not saved.";
    keptStatus.dataset.state = "warn";
  }
}

async function loadKept() {
  const reply = await ask({ type: "KRIKO_KEPT" });
  if (!reply.ok) {
    if (keptCounts) keptCounts.textContent = reply.error || "";
    return;
  }
  renderKept(reply.kept);
}

async function clearKept(what, said) {
  const reply = await ask({ type: "KRIKO_CLEAR", payload: { what } });
  if (!reply.ok) {
    if (keptStatus) keptStatus.textContent = reply.error;
    return;
  }
  if (keptStatus) {
    keptStatus.textContent = said;
    keptStatus.dataset.state = "ok";
  }
  renderKept(reply.kept);
}

for (const [id, what, said] of [
  ["clear-answers", "answers", "The saved answers are gone."],
  ["clear-pages", "pages", "The pages Kriko remembered are gone."],
  ["clear-intents", "intents", "The retry ids are gone."],
  ["clear-all", "all", "Everything Kriko kept is gone."],
]) {
  const button = document.getElementById(id);
  if (button) button.addEventListener("click", () => { void clearKept(what, said); });
}

void loadKept();

// ── the two clocks ──────────────────────────────────────────────────────
//
// Same rule again: the worker holds the verdict, this page renders it. The
// comparison was made against a floor the *app* stated, so nothing here
// knows which versions are compatible — which is what keeps this page from
// becoming a second, drifting copy of that rule.

const compatEl = document.getElementById("compat");

function renderCompat(compat) {
  if (!compat) {
    // Running standalone is valid without a local engine server.
    compatEl.textContent =
      `Extension ${chrome.runtime.getManifest().version}. Running standalone.`;
    delete compatEl.dataset.state;
    return;
  }
  if (compat.stale) {
    // The way out of an old extension is an update, and the reader is one
    // browser menu away from it. Naming that action is the whole difference
    // between a sentence they can act on and one that only says what is
    // wrong: the copy this page must not point at is the app's own staged
    // one, which is the install path this release turned off.
    compatEl.textContent =
      `Extension ${compat.running} is older than ${compat.minimum}. Update it.`;
    compatEl.dataset.state = "error";
    return;
  }
  compatEl.textContent =
    `Extension ${compat.running}. Needs ${compat.minimum} or newer.`;
  compatEl.dataset.state = "ok";
}

async function loadCompat() {
  const reply = await ask({ type: "KRIKO_COMPAT" });
  if (!reply.ok) {
    compatEl.textContent = reply.error;
    compatEl.dataset.state = "error";
    return;
  }
  renderCompat(reply.compat);
}

void loadCompat();

// ── the theme, remembered beside the address ────────────────────────────
//
// One key, `kriko.theme`, shared with the panel: choosing light or dark in
// either place is the choice the other one opens with. Absent, the system
// preference decides — and the stylesheet already paints that before this
// file has read anything.

const THEME_KEY = "kriko.theme";
const themeButton = document.getElementById("theme");
let optionsSky = null;

function repaintOptionsSky() {
  if (optionsSky) optionsSky.repaint();
}

const SUN_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="M4.9 4.9 6.3 6.3" /><path d="M17.7 17.7l1.4 1.4" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="M4.9 19.1 6.3 17.7" /><path d="M17.7 6.3l1.4-1.4" /></svg>';
const MOON_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" /></svg>';

function prefersLight() {
  return Boolean(window.matchMedia
    && window.matchMedia("(prefers-color-scheme: light)").matches);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  repaintOptionsSky();
  const light = theme === "light";
  // The icon is the way out of the theme the page is in, so it names the
  // action rather than the state.
  const label = light ? "Switch to dark theme" : "Switch to light theme";
  themeButton.innerHTML = light ? MOON_ICON : SUN_ICON;
  themeButton.setAttribute("aria-label", label);
  themeButton.title = label;
  themeButton.setAttribute("aria-pressed", light ? "true" : "false");
}

function toggleTheme() {
  const now = document.documentElement.dataset.theme || (prefersLight() ? "light" : "dark");
  const next = now === "light" ? "dark" : "light";
  applyTheme(next);
  try {
    chrome.storage?.local?.set?.({ [THEME_KEY]: next }, () => { void chrome.runtime.lastError; });
  } catch (_) {
    // A browser without local storage keeps the choice for this tab only.
  }
}

applyTheme(prefersLight() ? "light" : "dark");
themeButton.addEventListener("click", toggleTheme);
try {
  chrome.storage?.local?.get?.([THEME_KEY], (bag) => {
    const saved = bag?.[THEME_KEY];
    if (saved === "light" || saved === "dark") applyTheme(saved);
  });
} catch (_) { /* follow the system, as above */ }

// ── the motion profile, remembered beside the theme ─────────────────────
//
// One key, `kriko.motion`, shared with the panel: Calm / Standard / Vivid in
// either place is the profile the other opens with. Standard is the default,
// and the stylesheet already paints it before this file has read anything.
// The profile is only a `data-motion` attribute on the root — one mechanism,
// not a rule per transition — so the whole page answers to it at once.

const MOTION_KEY = "kriko.motion";
const MOTION_PROFILES = ["calm", "standard", "vivid"];
const motionGroup = document.getElementById("motion");

function applyMotion(profile) {
  const chosen = MOTION_PROFILES.includes(profile) ? profile : "standard";
  document.documentElement.dataset.motion = chosen;
  repaintOptionsSky();
  if (!motionGroup) return;
  for (const button of motionGroup.querySelectorAll(".motion-btn")) {
    button.setAttribute("aria-pressed", button.dataset.motion === chosen ? "true" : "false");
  }
}

function chooseMotion(profile) {
  applyMotion(profile);
  try {
    chrome.storage?.local?.set?.({ [MOTION_KEY]: profile }, () => { void chrome.runtime.lastError; });
  } catch (_) {
    // A browser without local storage keeps the choice for this tab only.
  }
}

applyMotion("standard");
if (motionGroup) {
  motionGroup.addEventListener("click", (event) => {
    const button = event.target.closest ? event.target.closest(".motion-btn") : null;
    if (button) chooseMotion(button.dataset.motion);
  });
}
try {
  chrome.storage?.local?.get?.([MOTION_KEY], (bag) => {
    if (MOTION_PROFILES.includes(bag?.[MOTION_KEY])) applyMotion(bag[MOTION_KEY]);
  });
} catch (_) { /* standard, as above */ }

// The panel may change the profile while this page is open; follow it so the
// two surfaces stay in step without a reload.
try {
  chrome.storage?.onChanged?.addListener?.((changes, area) => {
    if (area !== "local" || !(MOTION_KEY in changes)) return;
    const saved = changes[MOTION_KEY].newValue;
    applyMotion(MOTION_PROFILES.includes(saved) ? saved : "standard");
  });
} catch (_) { /* no change feed; the stored value still lands on load */ }

// ── a ripple under the pointer ──────────────────────────────────────────
//
// A CSS :active is a state, not a press: it cannot start where the pointer
// is or fade from it. One listener appends a dot; the animation removes it.

function reducedMotion() {
  return Boolean(window.matchMedia
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

optionsSky = window.__KrikoSunsetSky?.mountSunsetSky
  ? window.__KrikoSunsetSky.mountSunsetSky(document.getElementById("sunset-sky"), {
      getTheme: () => (document.documentElement.dataset.theme === "light" ? "light" : "dark"),
      getMotion: () => document.documentElement.dataset.motion || "standard",
      reducedMotion,
      wide: true,
    })
  : null;

document.addEventListener("pointerdown", (event) => {
  if (reducedMotion() || typeof event.clientX !== "number") return;
  const dot = document.createElement("span");
  dot.className = "page-ripple";
  dot.style.left = event.clientX + "px";
  dot.style.top = event.clientY + "px";
  document.body.appendChild(dot);
  dot.addEventListener("animationend", () => dot.remove());
});

// ── the panel tour, shown again on the next product page ────────────────
// The panel remembers that it showed the tour under `kriko.panelTour`.
// Clearing the key is all it takes: the next panel that opens checks it.
document.getElementById("tour").addEventListener("click", () => {
  const note = document.getElementById("tour-status");
  try {
    chrome.storage.local.remove("kriko.panelTour", () => {
      note.textContent = chrome.runtime.lastError
        ? "Could not reset the tour."
        : "Done.";
    });
  } catch (_) {
    note.textContent = "Could not reset the tour.";
  }
});


// ── buying help ─────────────────────────────────────────────────────────
//
// Two switches kept in local storage, and the one place the notifications
// permission is asked for: this page is an extension page, so the click is a
// gesture the browser accepts (a content script's is not).
(function buyingHelp() {
  const guard = document.getElementById("buyer-guard");
  const marks = document.getElementById("buyer-marks");
  const notify = document.getElementById("notify");
  const note = document.getElementById("notify-status");
  if (!guard || !marks || !notify) return;
  const say = (text) => { note.textContent = text; };
  chrome.storage?.local?.get?.(["buyerGuard", "buyerMarks"], (bag) => {
    guard.checked = bag.buyerGuard !== false;
    marks.checked = bag.buyerMarks !== false;
  });
  guard.addEventListener("change", () => chrome.storage.local.set({ buyerGuard: guard.checked }));
  marks.addEventListener("change", () => chrome.storage.local.set({ buyerMarks: marks.checked }));
  const showState = () => {
    chrome.permissions?.contains?.({ permissions: ["notifications"] }, (yes) => {
      void chrome.runtime.lastError;
      notify.textContent = yes ? "Notifications are on" : "Tell me when a watched price drops";
      notify.disabled = Boolean(yes);
    });
  };
  notify.addEventListener("click", () => {
    chrome.permissions.request({ permissions: ["notifications"] }, (granted) => {
      void chrome.runtime.lastError;
      say(granted ? "Notifications on." : "Notifications off.");
      showState();
    });
  });
  showState();
})();


// ── the step Kriko opened this page for ─────────────────────────────────
//
// The service worker opens this page by itself, once, when a step only the
// reader can take is missing (see `guideToOptions` in background.js). It
// cannot pass an address to `openOptionsPage`, so it leaves the step's name
// under one key and this page reads it, puts a ring on that section, brings
// it into view and puts the keyboard on its control. The key is cleared once
// read, so a later plain visit to this page highlights nothing.

const FOCUS_KEY = "krikoOptionsFocus";

function showStepNamed(step) {
  for (const section of document.querySelectorAll("[data-step]")) {
    if (section.dataset.step === step) section.dataset.focus = "1";
    else delete section.dataset.focus;
  }
  const section = document.querySelector(`[data-step="${step}"]`);
  if (!section) return;
  try {
    section.scrollIntoView({ block: "center", behavior: "auto" });
  } catch (_) { /* a page that cannot scroll is already in view */ }
  // The pending-sites button is the one thing to press; the address field is
  // the one thing to fill. Either may be absent (nothing pending), and then
  // the ring alone says where to look.
  const target = step === "sites" && !grantButton.hidden ? grantButton
    : step === "catalogs" ? (document.getElementById("offline-refresh") || null)
    : step === "address" ? input : null;
  if (target) target.focus({ preventScroll: true });
}

async function showStep() {
  let step = "";
  try {
    const got = await new Promise((resolve) => {
      chrome.storage.local.get([FOCUS_KEY], (bag) => resolve(bag || {}));
    });
    step = got[FOCUS_KEY] || "";
    if (step) chrome.storage.local.remove(FOCUS_KEY, () => { void chrome.runtime.lastError; });
  } catch (_) { /* no storage: the hash below still works */ }
  step = step || location.hash.replace(/^#/, "");
  if (step) showStepNamed(step);
}

// Opening the page again while it is already open does not reload it; the
// worker's write is the only sign, so follow it.
try {
  chrome.storage?.onChanged?.addListener?.((changes, area) => {
    if (area === "local" && changes[FOCUS_KEY] && changes[FOCUS_KEY].newValue) {
      void loadSites(false).then(() => { void showStep(); });
    }
  });
} catch (_) { /* a fresh load reads it anyway */ }


// ── the panel's glass, kept beside the theme ────────────────────────────
//
// One key, `kriko.glass`, shared with the panel: "solid" turns the see-through
// panel opaque and anything else leaves it as it is. The panel follows a
// change while it is open, so this page needs nothing but the write.

const GLASS_KEY = "kriko.glass";
(function panelGlass() {
  const box = document.getElementById("panel-solid");
  if (!box) return;
  try {
    chrome.storage?.local?.get?.([GLASS_KEY], (bag) => {
      box.checked = bag?.[GLASS_KEY] === "solid";
    });
  } catch (_) { /* unchecked, as the panel would be */ }
  box.addEventListener("change", () => {
    try {
      chrome.storage?.local?.set?.({ [GLASS_KEY]: box.checked ? "solid" : "glass" },
        () => { void chrome.runtime.lastError; });
    } catch (_) { /* a browser without local storage keeps the choice for this tab only */ }
  });
})();


// ── the passive pill, kept beside the panel's glass ─────────────────────
//
// Default on: the pill is what shows the answer to a reader who never opens
// the panel, and only an explicit "off" removes it. The content script reads
// the same key and follows this change, so a page already open loses its pill
// without a reload. Absent means on, exactly as `buyerGuard` does.

const RISK_PILL_KEY = "krikoRiskPill";
(function riskPillSetting() {
  const box = document.getElementById("risk-pill");
  if (!box) return;
  try {
    chrome.storage?.local?.get?.([RISK_PILL_KEY], (bag) => {
      box.checked = bag?.[RISK_PILL_KEY] !== false;
    });
  } catch (_) { /* checked, which is the default */ }
  box.addEventListener("change", () => {
    try {
      chrome.storage?.local?.set?.({ [RISK_PILL_KEY]: box.checked },
        () => { void chrome.runtime.lastError; });
    } catch (_) { /* a browser without local storage keeps the choice for this tab only */ }
  });
})();


// ── how much doubt to show ──────────────────────────────────────────────
//
// The setting belongs to the app (`info_sensitivity`), so this page reads and
// writes it through the worker and keeps no copy: the app's Settings screen
// and this one are the same value. With the app closed the choice cannot be
// read or kept, and the page says so rather than showing a default as if it
// were the reader's.

(function evidenceSensitivity() {
  const radios = [...document.querySelectorAll('input[name="sensitivity"]')];
  const note = document.getElementById("sensitivity-status");
  if (!radios.length || !note) return;
  const say = (text, state) => {
    note.textContent = text;
    if (state) note.dataset.state = state; else delete note.dataset.state;
  };
  const show = (value) => {
    for (const radio of radios) radio.checked = radio.value === value;
  };
  const closed = "Kriko is not running. Start it, then reload.";
  ask({ type: "INFO_SENSITIVITY" }).then((reply) => {
    if (!reply.ok) {
      for (const radio of radios) radio.disabled = true;
      say(closed, "warn");
      return;
    }
    show(reply.sensitivity || "all");
  });
  for (const radio of radios) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      ask({ type: "SET_INFO_SENSITIVITY", payload: { sensitivity: radio.value } }).then((reply) => {
        if (!reply.ok) { say(reply.error || closed, "error"); return; }
        show(reply.sensitivity);
        say("Saved.", "ok");
      });
    });
  }
})();


// ── offline catalogs ───────────────────────────────────────────────────────
//
// The panel asks the app first; these catalogs are the fallback when it is not
// running. The page lists what the worker stored, starts a refresh on a press,
// and never reads a catalog itself: the worker owns the bytes and the match.
(function offlineCatalogs() {
  const enabled = document.getElementById("offline-enabled");
  const list = document.getElementById("offline-packs");
  const refresh = document.getElementById("offline-refresh");
  const importBtn = document.getElementById("offline-import");
  const fileInput = document.getElementById("offline-file");
  const status = document.getElementById("offline-status");
  const quota = document.getElementById("offline-quota");
  if (!enabled || !list || !refresh || !status) return;

  const say = (text, state) => {
    status.textContent = text;
    if (state) status.dataset.state = state; else delete status.dataset.state;
  };
  const bytes = (size) => {
    if (!size) return "";
    if (size > 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(size / 1024))} KB`;
  };

  function render(packs) {
    list.textContent = "";
    if (!packs || !packs.length) {
      const empty = document.createElement("li");
      empty.className = "status";
      empty.textContent = "No catalog stored yet.";
      list.append(empty);
      return;
    }
    for (const pack of packs) {
      const row = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = `${pack.name || pack.pack_id} \u00b7 ${pack.version || ""}`;
      const size = document.createElement("span");
      size.className = "status";
      size.textContent = bytes(pack.size);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "quiet";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => {
        remove.disabled = true;
        ask({ type: "OFFLINE_REMOVE", payload: { packId: pack.pack_id } }).then((reply) => {
          if (!reply.ok) { remove.disabled = false; say(reply.error, "error"); return; }
          render(reply.packs);
          say("Removed.", "ok");
        });
      });
      row.append(name, size, remove);
      list.append(row);
    }
  }

  function load() {
    ask({ type: "OFFLINE_CATALOGS" }).then((reply) => {
      if (!reply.ok) {
        say(reply.error || "The offline catalog is not available here.", "warn");
        enabled.disabled = true;
        refresh.disabled = true;
        if (importBtn) importBtn.disabled = true;
        return;
      }
      enabled.checked = reply.enabled !== false;
      render(reply.packs);
      if (reply.quota && reply.quota.quota) {
        quota.textContent = `${bytes(reply.quota.usage)} of ${bytes(reply.quota.quota)} used by the extension.`;
      }
    });
  }

  enabled.addEventListener("change", () => {
    ask({ type: "OFFLINE_SET_ENABLED", payload: { enabled: enabled.checked } }).then((reply) => {
      if (!reply.ok) { say(reply.error, "error"); return; }
      say(enabled.checked ? "Offline answers are on." : "Offline answers are off.", "ok");
    });
  });

  // Reading the release page is a cross-origin request. Chrome asks inside a
  // gesture, and the gesture has to be this click: a message to the worker
  // arrives after it is gone.
  const askForRelease = () => new Promise((resolve) => {
    const origins = [
      "https://github.com/*",
      "https://objects.githubusercontent.com/*",
      "https://release-assets.githubusercontent.com/*",
    ];
    if (!chrome.permissions || !chrome.permissions.request) { resolve(true); return; }
    try {
      const answer = chrome.permissions.request({ origins }, (granted) => resolve(Boolean(granted)));
      if (answer && typeof answer.then === "function") {
        answer.then((granted) => resolve(Boolean(granted)), () => resolve(false));
      }
    } catch (_) {
      resolve(false);
    }
  });

  refresh.addEventListener("click", () => {
    refresh.disabled = true;
    say("Reading the release index\u2026");
    askForRelease().then((granted) => {
      if (!granted) {
        refresh.disabled = false;
        say("The browser did not allow reading the release page.", "warn");
        return null;
      }
      return ask({ type: "OFFLINE_REFRESH" });
    }).then((reply) => {
      if (!reply) return;
      refresh.disabled = false;
      if (!reply.ok) { say(reply.error, "error"); return; }
      const installed = (reply.results || []).filter((row) => row.state === "installed").length;
      say(installed ? `Updated ${installed} catalog${installed === 1 ? "" : "s"}.` : "Catalogs are current.", "ok");
      load();
    });
  });

  if (importBtn && fileInput) {
    importBtn.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      fileInput.value = "";
      if (!file) return;
      importBtn.disabled = true;
      say(`Importing ${file.name}\u2026`);
      file.arrayBuffer()
        .then((buf) => ask({
          type: "OFFLINE_IMPORT",
          payload: { filename: file.name, bytes: Array.from(new Uint8Array(buf)) },
        }))
        .then((reply) => {
          importBtn.disabled = false;
          if (!reply.ok) { say(reply.error || "Could not import catalog.", "error"); return; }
          render(reply.packs);
          say(`Imported ${reply.pack?.name || reply.pack?.pack_id || file.name}.`, "ok");
          load();
        })
        .catch((error) => {
          importBtn.disabled = false;
          say(error?.message || "Could not read file.", "error");
        });
    });
  }

  load();
})();
