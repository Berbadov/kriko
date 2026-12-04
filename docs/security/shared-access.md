# Shared access

One password lets a friend use Kriko Agent on the owner's keys — inside a Kriko
build only. Unknown first-timers get a few questions from a trial bundle.

Code: `src/app/sharekeys.py`. Endpoints: `/api/keys/shared/*` in
`src/app/web/routers/keys.py`. Screen: **Settings → Shared access**.

## What travels

| Thing | Lives | Can be used by |
|---|---|---|
| Mercury / DeepSeek keys | Owner's computer, and inside the sealed code | Kriko Agent, on the owner's or a friend's machine |
| Access code | One line the owner sends | Anyone with the password **and** this app |
| Password | Owner's head, sent separately | Nothing on its own |
| Pepper | Inside the shipped build, not this repository | Whoever holds the app |
| Device key | `~/.kriko/device.key`, DPAPI on Windows | This account, on this computer |

The password is never stored by either side. The friend keeps the opened grant,
sealed again under their own device key.

## Protocol

**Owner → code.** Type a password and press *Make an access code*.

1. `salt = 16 random bytes`;
   `key = scrypt(password ‖ pepper, salt, n=2¹⁵, r=8, p=1, dklen=32)`. The
   pepper is part of the passphrase, so a code and a build must match.
2. Payload `{"mercury": …, "deepseek": …}` as compact sorted JSON, sealed with
   AES-256-GCM under `key`, associated data
   `kriko/shared-access/grant/v1`.
3. Code: `base64url("KSA1" ‖ salt) + "." + base64url(nonce ‖ ciphertext)`.

**Code → friend.** Paste the code and the password. The salt and key come out
the same way; a wrong password, a damaged code, and another build's code give one
answer: *"the password is not the one this code was made with, or the code was
changed on the way."* The opened keys are sealed under the device key in
`~/.kriko/shared.json`. On Windows DPAPI means a copied `~/.kriko` opens nothing;
on macOS/Linux the device key is a 0600 file and does open — `status` reports
`"device": "dpapi" | "file"`.

`keys.require()` looks last at the shared grant: `os.environ`, `~/.kriko/env`,
shared, trial. The reader's own key always wins.

## Trial

A build can carry a bundle that needs no password:

```bash
python tools/make_share_pepper.py      # once per build (gitignored)
python tools/make_trial_access.py      # bake the bundle (gitignored)
```

It is the same payload sealed from the pepper alone
(`kriko/shared-access/trial/v1`), written to `src/app/trial_access.json`.
`TRIAL_QUESTIONS` (10 by default) counts one per Kriko Agent question in
`shared.json`. A bundle sealed by an older pepper is refused at freeze time, not
shipped; a build with no bundle offers no trial and draws no count.

**The count is a courtesy, not a wall.** It resets with app data. To bound the
loss, in this order: make a separate key pair for the trial, set a provider spend
limit, bake and publish, rotate the pair with the next release, and watch usage.

## Holds / does not hold

| Holds | Does not hold |
|---|---|
| Password alone gives nothing | A friend with access can recover the keys on their own machine — treat a code as "a friend can spend my keys" |
| Code + password need this app's pepper | The local API is unauthenticated; same-user software could ask it to spend a key |
| No key is written or returned in the clear | Revocation is rotating keys at the providers; nothing can reach into a friend's machine |
| A copied grant does not open on Windows | A code from a build without a pepper opens in any build |

## Operating it

**Owner:** save keys in Settings → Keys; Shared access → *Sharing your own keys
with a friend*; password of 8+ characters → *Make an access code*; send the code
and password in **two separate messages**. To revoke, replace both provider keys:
every old code stops working.

**Friend:** install the same build; paste the code and password → *Use these
keys*; ask a question. Own keys and settings are untouched, and *Forget them*
removes the grant. No server, account, or extra round trip is involved.
