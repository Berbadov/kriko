# How Kriko works

This page explains four things: how a page finds its catalog, how a catalog grows, how Kriko checks a finding, and where the files are.

## How a page finds its catalog

Kriko does not match the title of a listing. A site adapter turns the page into identity keys, for example `make=Toyota`, `model=Corolla` and `year=2019`.
Kriko compares these keys with every product in the catalog.

| Result | Meaning | What the panel shows |
|---|---|---|
| Recognised | The page and one product agree on every key. | The problems of that product. |
| One of several | The keys fit more than one product. | What the products share, and the list. |
| Probably this one | The nearest product is close but not exact. | Its problems, marked as a question. |
| Not recognised | No product is close. | The nearest product and the key that disagrees. |

Each catalog sets its own limits with `match_floor` and `match_probable` in its `vocabulary/gates.yaml`.
`POST /api/diagnose/identity` on the local engine returns the full comparison. The panel shows the short form.

## How a catalog grows

1. An agent studies a product category and writes a draft. A draft holds data only.
2. Kriko writes the draft files into `~/.kriko/drafts/<slug>/`. The file names are fixed.
3. You read the draft. Then you install it, amend it or discard it (`kriko drafts`).

An agent cannot put executable code in a draft. A draft cannot hold `build.py`, `coverage.py` or `pipeline/`.

A Quick Look is a second source of catalog data. It already has sources and quotes. Kriko files the Quick Look of a product that the catalog lacks when the Quick Look read every identity key.
Every claim in a shared catalog keeps its page and its quote.

## How Kriko checks a finding

| Check | Result |
|---|---|
| Quote check | Kriko refuses a quote that is not in the page that the agent read. |
| Pack gate | Kriko applies the gates of the catalog (`vocabulary/gates.yaml`) to each claim. |
| Refusal | Each refusal names the reason. |

A run that reaches its cost limit keeps the work that it finished.

### Evidence gate

A quote proves that a sentence is on a page. It does not prove that the claim is what the sentence says.
The evidence gate asks a small entailment model. The premise is the quote, widened to its passage. The hypothesis is the claim.

| Verdict | Decision | Result |
|---|---|---|
| Entailment at or above the threshold (default 0.70) | Accept | The claim enters the catalog. The verdict and the score stay on its evidence. |
| Contradiction | Drop | Kriko refuses the claim. The run says that the source says the opposite. |
| Neutral, or entailment below the threshold | Flag | Kriko holds the claim out. The log names it. |

The gate runs only where the `nli` extra is installed. Kriko ships no model.
Without the extra, with `KRIKO_NLI_MODEL=off`, or with a checkpoint that does not load, claims pass through marked `nli: unchecked`.

1. Install the extra: `pip install "kriko[nli]"`.
2. Optional: set the environment variable `KRIKO_NLI_MODEL` to another checkpoint. The default is `cross-encoder/nli-deberta-v3-small`.
3. Optional: set `KRIKO_NLI_ACCEPT` to change the threshold.

## Where the files are

| Path | Content | Survives the removal of a catalog |
|---|---|---|
| `~/.kriko/knowledge.sqlite` | Catalogs: products, claims, sources. | No. Only the rows of that catalog go. |
| `~/.kriko/app.sqlite` | History, settings, saved pages. | Yes |
| `~/.kriko/models.toml` | The price of each model. You can edit it. | Yes |
| `~/.kriko/drafts/` | Agent drafts before install. | Yes |
| `~/.kriko/env` | Provider keys. | Yes |
| `~/.kriko/extension/` | The prepared browser extension. | Yes |

The engine uses two databases on purpose. Removing a catalog must not remove history. History must not change a catalog digest.
