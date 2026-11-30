# Contributing

Kriko is MIT-licensed and developed in the open. Small, focused changes with a
test are the easiest to review.

## Setup

```bash
git clone https://github.com/Berbadov/kriko
cd kriko/extension
bun install
```

Bun 1.4.5 is required. Node 20+ is needed only to run `native-host/`. The
extension directory is its own package; run every command inside `extension/`.

## Gate

Run all four before opening a pull request:

```bash
cd extension
bunx tsc --noEmit
bunx eslint .
bun run test
bun run build:all
```

CI runs the same commands on Ubuntu. Tests use jsdom and fake IndexedDB and
never call a network or an AI provider.

## Add an AI provider

There are two kinds of answer route: a hosted or local model reached with an
OpenAI-compatible or vendor SDK (the "own key" route), and an installed CLI
agent. Search providers are separate and can be added on their own.

### A third-party model provider

1. `src/providers/types.ts` — add the id to `OwnProvider`, and give it an entry
   in `OWN_PROVIDER_LABEL`, `OWN_PROVIDER_DEFAULT_MODEL` and, when the endpoint
   is fixed, `OWN_PROVIDER_BASE_URL`.
2. `src/providers/index.ts` — map the id to an adapter. OpenAI-compatible
   endpoints use `openai.ts`; a different wire format gets its own adapter file
   next to it, implementing `CompleteFn`.
3. `src/providers/permissions.ts` — add the endpoint origin to `OWN_ORIGIN`.
4. `wxt.config.ts` — add the origin to `PROVIDER_ORIGINS` (optional host
   permissions).
5. `src/storage/settings.ts` — add the id to the `provider()` allow-list.
6. `tests/providers.test.ts` — cover the mapping and one completion.

The settings screen builds its provider list from `OWN_PROVIDER_LABEL`, so it
picks the new provider up without UI changes.

### A new local runtime

A local runtime is an own-key provider with no key and a loopback endpoint:

1. `src/providers/types.ts` — add the id to `OwnProvider`,
   `LOCAL_OWN_PROVIDERS`, the label, default model and base URL (for example
   `http://127.0.0.1:1234/v1`).
2. `src/providers/permissions.ts` — give it `http://127.0.0.1/*` in
   `OWN_ORIGIN`.
3. `src/providers/local.ts` — teach `discoverLocalModels` the runtime's model
   list endpoint.
4. `src/storage/settings.ts` — add the id to the allow-list.
5. `tests/providers.test.ts` — cover model discovery and the no-key path.

`wxt.config.ts` already requests `http://localhost/*` and
`http://127.0.0.1/*` as optional hosts, so no manifest change is needed unless
the runtime lives somewhere else.

### A search provider

1. `src/providers/types.ts` — add the id to `SearchProvider` and
   `SEARCH_PROVIDER_LABEL`.
2. `src/search/adapters.ts` — add the request and response mapping.
3. `src/providers/permissions.ts` — add the origin to `SEARCH_ORIGIN`.
4. `src/storage/settings.ts` — add the id to the primary and backup allow-lists.
5. `wxt.config.ts` — add the origin to `PROVIDER_ORIGINS`.
6. `tests/` — cover a successful query and an error.

### A new installed agent

The native host has its own allow-list:

1. `native-host/protocol.mjs` — add the id to `AGENT_IDS` and `AGENT_LABEL`.
2. `native-host/runner.mjs` — add the binary and its fixed read-only flags to
   `ALLOWED_BINARIES` and `AGENT_FLAGS`, the model flag if it takes one, and
   its sign-in command to `SIGN_IN`.
3. `src/providers/agent.ts` — add the id, label and any default model.
4. `tests/agents-runner.test.ts` and `tests/agents-protocol.test.ts` — cover the
   new id.

Never add a shell, a free-form command or a writable working directory to the
runner. The prompt is the only value that may vary.

### Releasing the native host

Users install the host from a GitHub release, not from `main`. After a change
in `native-host/`, bump `version` in `native-host/package.json` and
`HOST_VERSION` in `src/agents/install.ts` together, merge, then push the tag
`agent-host-v<version>`. The `agent-host` workflow packs the tagged source and
publishes the release the setup command points to.

## Style

- No comments unless the file or the block needs to explain why.
- Keep the engine in `src/engine/` free of browser APIs; it is shared.
- A change to the manifest belongs in `wxt.config.ts`, not in a built file.
