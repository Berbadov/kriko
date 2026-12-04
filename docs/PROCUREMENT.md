# Procurement

The **Procurement** screen holds equipment lines, each with the vendor quotes
gathered for it. This page records the decisions that are not visible in code.

## Money

- **A quote owns its currency and VAT.** `currency` is TRY, EUR, or USD in the
  screen (the API accepts any code with a rate). `vat_rate` is 0–100 and
  `vat_included` says whether the typed number is gross or net.
- **Both are shown.** `gross = net × (1 + rate)`; `net = gross ÷ (1 + rate)`.
  Totals show net, VAT, and gross. `capital` in the forecast is the gross paid.
- **A new quote defaults to 20% VAT** (Turkey's standard rate), changeable per
  line. A price saved before quotes existed reads at 0%, because that row never
  said which it was.
- **Rates are TRY per one unit** (Central Bank direction), so one table serves
  every pair: `A → B = amount × rate[A] ÷ rate[B]`. A currency with no rate is
  uncomparable and is never converted at 1.
- **Fetching is a press.** "Fetch today's rates" reads
  `tcmb.gov.tr/kurlar/today.xml` once, uses `ForexSelling`, and shows the
  bulletin date. Nothing polls. `source` says manual or fetched.

## Depreciation

Each line carries a method, useful life, salvage value, and (for VUK) a rate.

| Method | Charge | Stops at |
|---|---|---|
| `straight_line` | `(cost − salvage) ÷ life` per year | End of life |
| `declining_balance` | Twice the straight-line rate on falling book value | Salvage |
| `vuk` | The reader's `vuk_rate` on falling book value | Salvage |

VUK exists because Turkish tax practice has an official amortisman list. Kriko
does **not** ship that table: the GIB page is client-rendered and cannot be
verified automatically, so the reader supplies the rate. When a versioned source
exists, that becomes a data file, not a code change.

No failure rate is inferred from severity, and no repair cost is invented. A
repair price appears only where a source quotes one.

## Quotes, risk, landed cost

- A line holds up to 20 quotes; exactly one is selected, and only it drives the
  line total and forecast.
- A migrated price becomes one selected quote labelled "Migrated price" in the
  estimate's currency and default VAT.
- **Risk** (`src/app/quoterisk.py`) is a pure function of the quote: site tier
  from `sellers.json`, named seller, delivery days, warranty months, validity.
  Every level comes with its reasons. Unknown site is `unknown`, never green; a
  classified ad is red; a marketplace is amber until its seller is checked.
- **Landed cost** compares gross unit price in the estimate's currency. Delivery
  days and warranty months are terms, not money, so no delivery charge is
  invented; ties break on the shorter delivery. No rate means unranked, with the
  reason.

Price history per quote is not wired into the screen yet. The `pricewatch` store
already keeps per-URL points; no watch can be started from a quote row.

## Export

The workbook keeps its four sheets and adds **Accounting**; CSV writes the
Estimate sheet. Accounting columns are fixed:

`Item, Catalog, Asset category, Acquisition year, Useful life (years),
Depreciation method, Cost (net), VAT, Cost (gross), Salvage, Currency, Vendor,
Seller, Quote date, Document`

New columns go at the end. There is no vendor-specific import format without a
real sample file. "Asset category" and "Acquisition year" stay blank: the app
does not know them.

## Where it shows

The screen is the desk. Quote risk is a pure function in
`src/app/quoterisk.py`; the screen reads the same figures rather than computing
its own.

| Screen | Shows |
|---|---|
| Procurement | Gross committed per currency (never summed), quotes expiring in 14 days, lines at risk, unpriced lines, uncomparable currencies, Needs attention |
| Ask | A strip of the same counts when non-zero |
| Product | Best landed cost, saving vs next quote, risk, delivery, warranty, validity; or "Not in an estimate yet" |
| Compare | The same rows per product, plus one sentence when currencies differ |

A quote in the estimate's currency converts at 1. The accounting sheet leaves a
cell blank where no rate exists instead of writing a foreign amount under the
estimate's currency.
