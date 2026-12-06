# Use Kriko

The Kriko extension answers from catalogs that are stored in the browser. A catalog is one product category as data.
Some features need the local engine. The engine is optional. See "Local engine".

## First run

1. Install the extension. See [README.md](../README.md).
2. Open the extension settings.
3. In Catalogs, press Update catalogs.
4. In Sites, press Allow the pending sites. Press Read all product pages to allow all stores.
5. Open a product page. Press the toolbar button or Alt + K.

The panel shows one of four results. [HOW_IT_WORKS.md](HOW_IT_WORKS.md) explains them.

## Extension settings

| Section | Control | Effect |
|---|---|---|
| Catalogs | Answer from catalogs stored in this browser | Turns offline answers on or off. It is on by default. |
| Catalogs | Update catalogs | Reads the release index, checks the `sha256` of each `.kpack`, and stores the catalog. |
| Catalogs | Import .kpack file | Loads a local `.kpack` or `.sqlite` catalog file. |
| Sites | Allow the pending sites | Grants access to the listing sites that wait for permission. |
| Sites | Read all product pages | Lets Kriko match on any store. |
| Sites | Check again | Reads the site list again. |
| Panel | Make the panel opaque | Removes the transparency of the panel. |
| Panel | Show a small Kriko pill beside product titles | Shows the last automatic check in one line. It is on by default. |
| Doubt | Show everything | Shows all findings. This is the default. |
| Doubt | Hide thin evidence | Hides findings with thin evidence. |
| Doubt | Strict: only solid evidence | Shows only findings with solid evidence. |
| Saved here | Forget the saved answers, the pages, the retry ids, or everything | Deletes the data that the extension keeps. |
| Shopping | Check carts and payment pages before I pay | Checks carts and payment pages. It is on by default. |
| Shopping | Mark products that break what I need | Marks the products that break what you need. It is on by default. |
| Shopping | Tell me when a watched price drops | Asks the browser for permission to show notifications. |
| Local engine address | Save and test | Sets the engine address. The default is `http://127.0.0.1:8787`. |
| Tour | Show it again | Starts the introduction again. |

Update catalogs asks once for permission to reach GitHub release hosts. The extension fetches nothing during ordinary browsing.

## Local engine

The local engine adds research, price watch and the buyer card to the extension panel.

1. Run `tools/setup.sh` once. Activate `.venv`.
2. Run `python -m app.web`. The engine listens on `127.0.0.1:8787`.
3. In the extension settings, press Save and test.

The API documents are at `http://127.0.0.1:8787/api/docs`.

## Research

When no installed catalog knows a product, the panel offers Research. Research needs the local engine and an agent.

1. Press Research in the panel.
2. Choose an agent.
3. Wait for the result.

The Quick Look result lists each risk with the page and the quote that support it. Kriko refuses a quote that is not in the page.
[KRIKO_AGENT.md](KRIKO_AGENT.md) describes the built-in agent.

## Buyer card

With the local engine running, the panel shows an "As a purchase" card on a product page.

| Item | Content |
|---|---|
| Price | Lowest seen, Usual price, High right now, Not enough history, or First sighting. |
| Discount | Discount holds up, Old price looks invented, Not a real sale, or Discount unchecked. |
| Listing check | Seller warnings, a rating that is discounted after few ratings, and claims that the page does not back. |
| Watch this price | Sets a target price. The panel tells you at or below the target. |
| I bought this | Notes the purchase. |

## Command line

Run `kriko <command> --help` for the options. Most commands accept `--json`.

| Command | Does |
|---|---|
| `kriko packs` | Lists installed catalogs. |
| `kriko install <file.kpack>` | Installs a catalog file. |
| `kriko uninstall <pack_id>` | Removes a catalog. |
| `kriko enable <pack_id> [--disable]` | Turns a catalog on or off. |
| `kriko build packs/<name> [--out <file>]` | Builds a catalog folder into a `.kpack` file. |
| `kriko lookup brand=<b> model=<m>` | Asks the installed catalogs about a product. |
| `kriko prefs`, `kriko costs`, `kriko sites` | Show or change the agent, the costs and the readable sites. |
| `kriko tui` | Opens the operator console. |
| `kriko mcp` | Runs the MCP server on standard input and output. |

## MCP server

An external chat client can use the installed catalogs through MCP. Start the server with `python -m app.mcp_server`, `kriko mcp` or `kriko --mcp`.

| Tool | Does | Spends an agent |
|---|---|---|
| `lookup` | Answers from the installed catalogs. Each claim carries its page and quote. | No |
| `get_subject` | Returns one product with its attributes, relations and claims. | No |
| `list_subjects` | Lists the products of the catalogs. | No |
| `chat_turn` | Runs a buying turn with web research. It writes nothing. | Yes |

Other tools support catalog authoring. See `src/app/mcp_server.py`.

## Privacy

| Item | Behavior |
|---|---|
| Extension | Contacts no Kriko tracking server. Needs no account and no provider key. Reaches GitHub release hosts only when you press Update catalogs. |
| Share queries (`share_queries`) | Off by default. When on, the engine sends the lowercase brand and model, `hit` or `miss`, the product id on a hit, and the category. It sends no link, no title and no time. |
| Daily count (`presence_enabled`) | Off by default. When on, the engine sends a random install id and the app version once a day. |

Turn on an option with `PUT /api/prefs` on the local engine. Set the value to `1`.
