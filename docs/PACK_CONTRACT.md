# The pack contract

A pack is a folder under `packs/`. It holds one product category as data. The word catalog means the same thing.
`src/kriko/pack/manifest.py` checks this contract when it loads a pack. `src/kriko/tests/test_pack_contract.py` checks every pack in the repo.
Fix a failing pack in the pack. Do not change the test.

```mermaid
flowchart LR
    DIR["packs/&lt;name&gt;/<br/>pack.toml, data/, README"] --> BUILD["kriko build"]
    BUILD --> KPACK[".kpack"]
    KPACK --> INSTALL["kriko install"]
    INSTALL --> STORE["SQLite store"]
    STORE --> LOOKUP["resolve keys, then query claims"]
```

## Required minimum

1. `pack.toml` with a `[pack]` table. Required keys: `id`, `name`, `version`. Read keys: `publisher`, `license`, `origin`.
2. A non-empty `[identity]` table. Each subject kind lists at least one attribute key that makes a subject distinct.
3. A `data/` folder with at least one `*.yaml` file. Kriko searches the folder recursively.
4. A `README.md` that says what the pack covers.

`packs/drill/` holds exactly this minimum.

A pack that ships `research/templates.yaml` must also declare `languages` in `[pack]`. Use language codes, most important first.
A pack can declare `markets` (region codes) in `[pack]`.

## The identity declaration

`[identity]` decides what "the same product" means. Two packs merge their rows only when they hash a product in the same way.

- Too few keys make different products collide.
- Too many keys split one product, and its claims never meet.

Both errors are silent. Kriko rejects an empty `[identity]`.

## Optional parts

| Part | Content |
|---|---|
| `vocabulary/` | Terms and gates, read as pack rows and not as Python. |
| `research/principle.md` | What is worth surfacing in this category. Briefs quote it. |
| `research/templates.yaml` | Search templates. |
| `research/skill.md` | The method to identify a product. |
| `trust/` | Source tiers for ingestion (`source_tiers.yaml`). |
| `adapters/` | Per-site rules as JSON data. They map a listing page to identity keys. |
| `build.py` | A custom builder, for data that the generic builder cannot shape. |
| `pipeline/` | The path from raw sources to shipped claims. |
| `coverage.py` | The coverage report of the pack. |

An adapter is data. It holds no JavaScript and no executable string. Installing a pack must never let it run code on a page.
`src/kriko/adapters.py` and the extension interpret the adapter format. To add a rule, extend them in a review.

## Source tiers and credibility

`src/kriko/pack/credibility.py` gives each source one tier: `official`, `press`, `community`, `commercial`, `weak` or `unknown`.
It stores the tier in `sources.source_tier` and the findings in `packs.credibility_json`.

Three rules apply to every claim that ships evidence:

- A `high` severity claim needs at least one official source.
- A claim whose sources are all weak or unknown has nothing to check its words against.
- A claim with only community sources needs two distinct domains.

By default Kriko records the findings and does not reject the claim. `kriko build <folder> --strict-credibility` fails the build instead.
The file `trust/source_tiers.yaml` of a pack fills in domains that the shared lists do not know.

## Authority

When this page and the code disagree, `src/kriko/tests/test_pack_contract.py` decides. `manifest.py` comes next.
To start a pack, copy `packs/drill/`.
