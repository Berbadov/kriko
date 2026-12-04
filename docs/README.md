# Kriko docs

Every page here describes what ships today. There is no archive folder: git
history is the archive, and `CHANGELOG.md` is the release record.

| If you want to… | Read |
|---|---|
| use the app, screen by screen | [USAGE.md](USAGE.md) |
| understand matching, catalogs, evidence | [HOW_IT_WORKS.md](HOW_IT_WORKS.md) |
| change code without breaking a boundary | [ARCHITECTURE.md](ARCHITECTURE.md) |
| ship a catalog for a new category | [PACK_CONTRACT.md](PACK_CONTRACT.md) |
| work on colour, type, motion, layout | [DESIGN.md](DESIGN.md) |
| understand the hosted research stack | [KRIKO_AGENT.md](KRIKO_AGENT.md) |
| work on the Estimate | [PROCUREMENT.md](PROCUREMENT.md) |
| understand shared keys and the trial | [security/shared-access.md](security/shared-access.md) |
| take a request from words to merged code | [DOCTRINE.md](DOCTRINE.md) |

## The five rules for a doc

1. **One page, one job.** If it needs two, split it.
2. **Lead with the answer.** First screen: one sentence, then a table, diagram,
   or screenshot. No preamble.
3. **Point, don't copy.** Name the file or command that owns a fact. A second
   copy goes stale; the code is the source.
4. **Visual before prose.** Table, `mermaid` diagram, screenshot, or command —
   in that order.
5. **Delete, don't date.** When a plan ships or dies, delete the page in the
   same change. A dated plan in `docs/` is a bug.

Hard limits: `docs/*.md` ≤ 150 lines, root `README.md` ≤ 100. The gate checks
relative links and the limits (`tools/check_docs.py`, run by `tools/gate.sh`).
