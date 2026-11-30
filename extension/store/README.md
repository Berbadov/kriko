# Chrome Web Store listing package — Kriko 0.7.0

Everything here is copy for the Chrome Web Store developer console. Nothing in this folder is loaded by the extension.

| File | Console field |
| --- | --- |
| `listing-en.md` | Store listing → English locale: **Name** (max 75), **Summary** (max 132), **Description**. The suggested category and 5 search keywords are at the bottom of the file. |
| `listing-tr.md` | Store listing → Turkish locale: the same three fields, written for Turkish readers. |
| `screenshot-1.png` … `screenshot-5.png` | Store listing → **Screenshots** (1280×800, no alpha). Each is a real screenshot of the built extension over a stub shop page with invented products, framed with a headline. |
| `promo-small-440x280.png` | Store listing → **Small promo tile** (440×280). |
| `marquee-1400x560.png` | Store listing → **Marquee promo** (1400×560). |
| `permissions.md` | Reviewer-facing notes: the single-purpose statement, a one-sentence justification for every permission and host permission (including `nativeMessaging` and the optional hosts), the data-usage disclosure answers, and the "remote code: no" statement. |

Screenshots, in order:

1. A finished check with cited findings in the floating panel over a product page.
2. The price-tracking list with change percentages and the 90-day low.
3. The K button beside product names on a listing page.
4. Compare: three products side by side with a verdict.
5. The AI-source settings on the local-agents section, connected.

Also needed in the console (not in this folder): the privacy policy URL `https://kriko.cc/privacy/` (required for the `identity` permission and the host permissions), the 128×128 icon (`../public/icon-128.png`), and the store zip (`bun run zip` in `extension/` → `.output/kriko-extension-<version>-chrome.zip`).

The screenshots were taken from the real built extension with a temporary profile; the agent-host helper that screenshot 5 required was uninstalled afterwards and the machine was verified clean (no `HKCU\...\NativeMessagingHosts\cc.kriko.agents` keys, no `~/.kriko/agent-host`).
