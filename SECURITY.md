# Security

## Report a problem

Email **krikocc@proton.me** with what you found, how to reproduce it, and the
extension version and browser. Do not open a public issue for a vulnerability.
Please do not test against other people's accounts or data.

## Scope

The extension, `shared/` and `native-host/` in this repository. The hosted
gateway at `api.kriko.cc` is operated separately; report gateway issues to the
same address.

## The native host

`native-host/` is installed by the user with one `npx … install` command, from
a package that the `agent-host` workflow packs from the tagged source, and is
started by the browser over native messaging. It is the only part of Kriko that
runs outside the browser sandbox.

It may:

- listen only to the extension ids in its manifest: the store id, plus any id
  the user passed with `--extension-id`;
- run one of three fixed binaries (`claude`, `codex`, `vibe`) with a fixed flag
  list, no shell, and a fresh temporary working directory;
- read the prompt it is given, stream the answer back, and enforce a timeout and
  a 4 MiB output cap.

It may not:

- run any other command, or a command containing user-supplied arguments;
- write outside `~/.kriko/agent-host`; each agent runs with a read-only sandbox
  or with its write and shell tools removed, in a fresh temporary directory;
- open a network port unless the user runs `cli.mjs serve` themselves, in which
  case the bridge binds `127.0.0.1`, requires a bearer token from
  `~/.kriko/agents.token`, and checks the `Origin`.

## Secrets

API keys entered in the extension are stored in `chrome.storage.local` in the
user's browser profile and sent only to the provider or local runtime the user
chose. They are never logged by Kriko. The Google OAuth client id in
`extension/.env.production` is a public client id, not a secret.
