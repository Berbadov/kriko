# Kriko Agent

Kriko Agent is the built-in research agent. Mercury 3 plans and writes. DeepSeek Search and Fetch supply the web pages.
Kriko Agent runs in the local engine (`src/app/providers/kriko_agent.py`). It needs both keys.

```text
question -> scope -> search plan -> read pages -> extract with quotes -> answer
              |                          |
              scope sets the call cap    quote check, then entailment gate if on
```

## Keys

| Variable | Provider | Used for |
|---|---|---|
| `MERCURY_API_KEY` | Mercury | The model that plans and writes. |
| `DEEPSEEK_API_KEY` | DeepSeek | Search and page fetch. |

Kriko reads each key from the environment, then from `~/.kriko/env`.

## Fixed settings

Kriko Agent uses Mercury 3 only. A setting cannot change the model.

| Setting | Value |
|---|---|
| Temperature | 0.5 |
| Context window | 1,000,000 tokens |
| Output per answer | 16,384 tokens. 32,768 tokens when the agent writes a whole catalog. |
| Retrieval | 4 requests at once, at least 0.21 seconds between requests |
| Search cache | 15 minutes |
| Page cache | 60 minutes |
| Cache size | 500 entries, in `kriko-agent.sqlite3` in the `cache` folder next to `app.sqlite` |
| Brief | Clipped to 32,000 characters. The chat history in it is at most 24,000 characters. |

## Bounds of one turn

| Bound | Value | At the bound |
|---|---|---|
| Turn deadline | 120 seconds | Kriko refuses the next retrieval. |
| Mercury request | The smaller of 45 seconds and the time left | The request ends. |
| One DeepSeek call | The smaller of 10 seconds and (time left minus 1.5) divided by 3 | The call reports that it did not answer in time. The turn continues. |
| Tool rounds | 4. 5 when the scope asks for more. | "Mercury exceeded the web research round limit" |
| Tool calls | At most 12. At least 3. | "Mercury requested web access after its tool budget ended" |
| Output | 16,384 tokens (32,768 when authoring) | A truncated answer is an error. |

## Scope before search

One call without tools (at most 20 seconds) names the complexity of the product and up to eight aspects that need evidence. The complexity is simple, moderate or complex.

| The scope sets | Effect |
|---|---|
| Search-call cap | The smaller of two numbers: the dial cap plus 0, 2 or 4 (simple, moderate, complex), and one call for each aspect plus one. At most 12. At least 3. |
| Finding cap | 4, 6 or 10 findings. |

The scope fails open. A timeout or an unreadable scope leaves the dial alone, and the run goes on.

## Dials

Set a dial with `PUT /api/prefs` on the local engine. The range is 0 to 100. The default is 50.

| Setting | Effect |
|---|---|
| `kriko_agent_thoroughness` | Search-call cap from 3 (value 0) to 8 (value 100). Results for each search from 2 to 5. |
| `kriko_agent_validation_sensitivity` | Minimum quote length from 8 characters (value 0) to 20 characters (value 100). At 80 or more, a quote must also match the source text exactly. |

## Source kinds

The `search` tool takes a `kind` argument from a closed list.

| Kind | Source |
|---|---|
| `forums` | Owner forums and discussion threads |
| `reviews` | Professional reviews and long-term tests |
| `news` | News reports |
| `recalls` | Recalls, service bulletins and official notices |
| `manufacturer` | The documentation of the manufacturer |
| `video` | Video reviews and teardowns |

The prompt tells the agent to name the kind before it searches. It also tells the agent to use more than one kind for a consequential question.

## Actions in the app

The agent has three named actions (`src/app/agentactions.py`). The text of an answer never creates an action.

| Action | Effect | Needs a press |
|---|---|---|
| `remember` | Saves one lasting preference in the profile. | No |
| `open` | Opens a screen. | Yes |
| `start_quick_look` | Starts one Quick Look. It spends credits. | Yes |

An action that spends credits comes back as `proposed`. Page text cannot spend credits.

## Cost

| Item | Rate |
|---|---|
| Mercury 3 input | 0.10 USD per million tokens |
| Mercury 3 output | 0.35 USD per million tokens |
| DeepSeek search or fetch | 0.00075 USD per request |

The rates are in `src/app/models.toml`. They are estimates. The invoice of the provider is the real cost.
