# The pack contract

A **pack** is a directory under `packs/`: one product category as data.
`src/kriko/pack/manifest.py` enforces this page on load, and
`src/kriko/tests/test_pack_contract.py` enforces it across every pack in the
repo. A failing pack is fixed in the pack, never in the test.

```mermaid
flowchart LR
    DIR["packs/&lt;name&gt;/<br/>pack.toml, data/, README"] --> BUILD["kriko build<br/>refuses no subjects, no claims"]
    BUILD --> KPACK[".kpack"]
    KPACK --> INSTALL["kriko install"]
    INSTALL --> STORE["SQLite store"]
    STORE --> LOOKUP["resolve keys, then query claims"]
```

## Required minimum

1. **`pack.toml`** with `[pack]`: `id` (stable, publisher-namespaced), `name`,
   `version`. `publisher`, `license`, `origin` are read, not enforced. A pack
   that ships searches also declares `languages` (codes, most important first)
   and `markets`; `research/templates.yaml` without `languages` does not build.
2. **A non-empty `[identity]`**: each subject kind maps to at least one
   attribute key that makes it distinct.
3. **`data/`** with at least one `*.yaml`, searched recursively.
4. **`README.md`**: what the pack covers, in prose.

`packs/drill/` is exactly this floor and passes.

## `[identity]` is the consequential declaration

It decides what "the same product" means. Two packs merge their rows only if
they hash a product identically. Too narrow and different products collide; too
specific and one product splits, so its claims never meet. Both fail silently.
An empty `[identity]` is rejected. Different shapes are allowed: rows union on
attribute overlap (`src/kriko/tests/test_lookup.py`) instead of collapsing.

## Optional parts

None is required; each buys maturity.

| Part | Provides |
|---|---|
| `vocabulary/` | Gate and adapter terms read as pack rows, not Python |
| `research/principle.md` | What is worth surfacing in this category, quoted into briefs |
| `research/templates.yaml` | Searches with `{label}`, `{alias}`, identity keys; effective requirement |
| `research/skill.md` | Optional identity-resolution method |
| `trust/` | Source trust tiers for ingestion |
| `adapters/` | Per-site identity, context, derive, ignore rules, and `local_panel` selectors |
| `build.py` | A custom builder when the generic one cannot shape the data |
| `pipeline/` | Raw sources → shipped claims; the largest mature part |
| `coverage.py` | The pack's own coverage report |

**Adapters are data, and that is a security boundary.** No JavaScript, regex, or
executable string anywhere: installing a pack must never grant code execution on
a page. The vocabulary is interpreted by `src/kriko/adapters.py` and the
extension; closing a gap means extending those in review.

## Where claims come from

`src/kriko/pack/credibility.py` assigns each source a tier — `official`,
`press`, `community`, `commercial`, `weak`, `unknown` — into
`sources.source_tier`, and records findings in `packs.credibility_json`.

Three rules run on every claim that ships evidence:

- a `high` severity claim needs at least one official source;
- a claim whose sources are all weak or unknown has nothing to check its words
  against;
- a community-only claim needs two distinct domains; one thread is an anecdote.

The check is **recorded, not enforced**, by default. `kriko build
--strict-credibility` turns the rules into a failed build. A pack's own
`trust/source_tiers.yaml` fills domains the shared lists do not recognise; the
shared lists win where they have an opinion.

## Authority

`src/kriko/tests/test_pack_contract.py` is the authority on disagreements,
followed by `manifest.py`. Copy `packs/drill/` to start.
