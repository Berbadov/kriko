# How Kriko works

Four things: how a page finds its catalog, how a catalog grows, what a check
does, and where the files live.

## How a page finds its catalog

Kriko never matches a listing title. A site adapter turns the page into
**identity keys** (`make=Toyota`, `model=Corolla`, `year=2019`), and the engine
compares those keys with every product in the catalog.

| Result | Meaning | What you see |
|---|---|---|
| **Recognised** | Page and one product agree on every key | That product's problems |
| **One of several** | Every key fits more than one product | Only what they share, plus the list |
| **Probably** | The nearest product is close, not exact | Its problems, marked as a question |
| **Not recognised** | No product is close | The nearest product and the key that disagrees |

The catalog sets its own limits (`match_floor`, `match_probable` in
`gates.yaml`). `POST /api/diagnose/identity` returns the full comparison; the
panel shows the short form.

## How a catalog grows

1. You name a product category.
2. An agent studies it and proposes a data-only draft.
3. Kriko writes the draft. You read it, then install, extend, or discard it.

An agent cannot put executable code in a draft: Kriko writes every file and the
names are fixed.

A **quick look** is raw material too. It already has sources and quotes, so a
product the catalog lacks can be filed from it (`categorypack.add_subject`). A
catalog shared between readers is the sum of their grounded quick looks, and
every claim still carries its page and quote.

Classification of a saved look runs deterministic checks first. When they
abstain, the agent selected in **Agents** proposes a category with exact
evidence phrases; Kriko validates the catalog id, title scope, confidence, and
quoted phrases before accepting it. An uncertain result keeps the reason and the
leading candidates, so a later reader can see why it abstained.

## What a check does

| Stage | Work |
|---|---|
| Discovery | Plan searches, collect pages |
| Extraction | Read each page, copy each quotation |
| Ingestion | Prove each quotation is in its page, then apply the catalog's bar |
| Ledgering | Record every refusal and its reason |

Kriko refuses a quote that is not in the page the agent read, and a figure with
no source. Every refusal names the correction. Without refusals, a check that
keeps nothing looks like a check that keeps everything.

A check that hits its cost limit keeps its finished work; it is stopped, not
failed.

### The evidence gate

A quote proves a sentence is on a page. It does not prove the claim is what the
sentence says. So a quoted claim is also read against the page by a small
entailment model (premise: the quote widened to its passage; hypothesis: the
claim).

| Verdict | Decision | Result |
|---|---|---|
| entailment ≥ threshold | **accept** | Claim enters, verdict and score kept on its evidence |
| contradiction | **drop** | Claim is refused; the run says the source says the opposite |
| neutral or weak | **flag** | Claim is held out, named in the log and coverage report for re-sourcing |

It is **off** unless configured — the installer carries no model. With no `nli`
extra, `KRIKO_NLI_MODEL=off`, or a checkpoint that will not load, claims pass
through marked `nli: unchecked`.

```bash
pip install "kriko[nli]"
set KRIKO_NLI_MODEL=cross-encoder/nli-deberta-v3-small   # KRIKO_NLI_ACCEPT=0.70
```

## Where the files live

| Path | Contents | Survives catalog removal |
|---|---|---|
| `~/.kriko/knowledge.sqlite` | Catalogs: products, problems, sources | That catalog's rows do not |
| `~/.kriko/app.sqlite` | History, settings, saved pages | Yes |
| `~/.kriko/models.toml` | Price of each model (editable) | Yes |
| `~/.kriko/drafts/` | Agent drafts, before install | Yes |
| `~/.kriko/env` | Research keys from Settings | Yes |
| `~/.kriko/extension/` | Prepared browser extension | Yes |

Two databases on purpose: removing a catalog must not remove history, and
history must not change a catalog digest. `/api/health` reports both.
