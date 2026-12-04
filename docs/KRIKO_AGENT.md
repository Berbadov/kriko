# Kriko Agent

The app's fixed hosted research stack: **Mercury 3** plans and writes;
**DeepSeek Search and Fetch** supply evidence. It appears under **Settings →
Agents** once both keys exist. This page is the contract, not the history.

```text
question → scope → search plan → read pages → extract with quotes → answer
              │                         │
              └ retrieval pool, cap     └ quote check, then entailment if on
```

## Keys

```bash
MERCURY_API_KEY=...    # Settings → Keys, or ~/.kriko/env
DEEPSEEK_API_KEY=...   # writes and plans; receives the brief and supplied evidence
```

Kriko Agent is pinned to Mercury 3 so a per-agent preference cannot silently
change the benchmarked stack: temperature 0.5, a 1M-token context window, 16,384
output tokens (32,768 when authoring a whole catalog). Reasoning counts against
the same ceiling.

Requests are coalesced, four at a time, paced at 0.21s per process to stay under
DeepSeek's 5-QPS account limit. Successful searches cache 15 minutes and fetched
pages one hour in `~/.kriko/cache/kriko-agent.sqlite3` (max 500 entries, no
keys). The brief is clipped to 32,000 characters and the newest 24,000 characters
of chat travel with it.

## Bounds of one turn

Every bound ends the turn with a sentence, never silence.

| Bound | Value | At the bound |
|---|---|---|
| Turn deadline | 120s | The next retrieval is refused; the deadline is the reason |
| Mercury request | `min(45s, time left)` | Stream cut, error carried in the reply |
| One DeepSeek call | `min(10s, (time left − 1.5) / 3)` | That call reports "did not answer in time"; the turn continues |
| Tool rounds | 4 (5 when a scope asked for more) | "Exceeded the web research round limit" |
| Tool calls | 12; dial 3/5/8 unless a scope resized it | "Requested web access after its tool budget ended" |
| Response ceiling | 16,384 tokens (32,768 authoring) | A cut-off answer is kept where it can be, refused where it cannot |
| Waiting on a tool | `time left + 1s`, then cancelled | "The search service did not answer in time" |
| Retrieval pool | 4 at once, 0.21s pacing | Queued, not dropped |

The pool is not joined on the way out: an abandoned worker ends on its own.
Joining it is what turned one slow socket into a stuck job.

Every retrieval reports one line through `on_step` — `searching: <query>`,
`search (cached): <query>`, `3 result(s): <query>`, `search failed: <query>`, or
the trial count — so the run log moves while the turn runs.

## Scope before search

One tool-less Mercury call (`scope_for`, ≤ 20s) names the product's complexity
and up to eight aspects that each need evidence. It sizes three things only:

| It sets | Effect |
|---|---|
| Retrieval pool | Dial + 0/2/4, never more than one per aspect + 1, floor 3, ceiling 12 |
| Finding cap | 4 / 6 / 10 risks, most serious first |
| Checklist | Each aspect and its query, to cover before answering |

It **fails open**: a timeout, error, or unreadable scope is `None`, the run says
so, and the dial alone applies.

## Dials

| Dial | Values | Sets |
|---|---|---|
| Thoroughness | Low / Default / High | Search-call ceiling 3/5/8; results per search 2/4/5 |
| Validation sensitivity | 0–100% | Quotes of 8–20 characters; ≥ 80% also requires an exact case-sensitive quote |
| Web search | Agent's own (default) / Kriko's | Who searches and reads |

Kriko's web search is experimental. The default is the agent's own, because its
quotes cannot be checked against pages Kriko did not fetch. A CLI with no web
tools (codex, mistral-vibe) is searched for by Kriko regardless, and the run says
the dial asked otherwise.

## Source kinds

The `search` tool takes `kind` from a closed vocabulary — forums, reviews,
recalls, manufacturer, video, news. The prompt says to decide the kind before
searching, put that kind's word in the query, and use more than one kind for a
consequential question. An unknown kind is refused.

## What it may change in the app

The agent has three named actions and no others. They arrive as tool calls
(`reply.actions`, `src/app/agentactions.py`); the answer's prose never creates
one.

| Action | Does | Press needed |
|---|---|---|
| `remember` | Adds one lasting preference to **For you** | No; removable there |
| `open` | Opens a screen the reader asked to see | Yes |
| `start_quick_look` | Starts one Quick Look and saves its risks | Yes; it spends credits |

A new spending or installing action comes back as `proposed`, and its screen runs
it only on a press. Page text cannot spend credits or change an installed
catalog.

## Buying questions

A buying turn identifies the product, researches the gaps, then names one. The
answer owes: the product it is about, the price it saw, what makes it fit the
reader's stated needs, and what would change the pick. It says when the evidence
is thin instead of guessing.

## Cost

Reported from Mercury's own token usage and the model catalogue's rates;
DeepSeek is estimated at $0.00075 per successful request. If Mercury omits usage,
the total is **unknown**, never a partial amount presented as the cost.

Provider rules live at [Inception](https://docs.inceptionlabs.ai/) and the
[DeepSeek Search guide](https://api-docs.deepseek.com/guides/search/). The code
is `src/app/providers/apiagent.py` and `src/app/providers/agentplan.py`.
