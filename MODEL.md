# Valuation model — token-radar-01 entry

## Formula

```
implied_value = TVL x category_multiple x growth_factor x maturity_factor
```

- **category_multiple** — median market-cap/TVL of launched peers in the same
  DefiLlama category. Peer ratios are winsorized at the 5th–95th percentile
  before any median is taken, and each category median is shrunk toward the
  global median with a pseudo-count of 6 peers, so a category with two peers
  cannot produce a wild multiple. On this snapshot the global (winsorized,
  shrunk base) multiple is **0.214**.
- **growth_factor** — `1 + 0.55 * tanh(change_7d / 45)` with `change_7d` in
  percent. Bounded in (0.45, 1.55); a one-week TVL spike cannot hijack the
  board. Missing change data is neutral (1.0).
- **maturity_factor** — log-normal hump over age in days since DefiLlama
  first tracked the protocol, peaking at 730 days, floor 0.6, peak 1.1:
  `0.6 + 0.5 * exp(-(ln(max(age,30)/730))^2 / (2 * 0.85^2))`. Missing
  `listed_at` is 0.85.

## Held-out validation (the honest part)

The 129 launched protocols with a real market cap (15 further records show
a market cap of exactly 0 and are excluded as data errors) were split in
half by slug order. Multiples were fitted on one half and used to predict
the other half's actual market caps with the full formula; then the halves
were swapped.

| Fitted on | Tested on | Median abs. error | Within 2x of actual |
|---|---|---|---|
| 64 launched peers | 64 launched peers | 92.7% | 28.1% |
| 64 launched peers | 64 launched peers | 91.3% | 26.6% |

Pooled held-out median error: **92.1%**. A multiple-only variant (no growth
or maturity factors) scored 92.8% pooled in the same test, so the two
adjustment factors earn their place, barely. These numbers are printed on
the dashboard itself, next to the board: the values are a ranking with a
wide band around them, not price targets. Each row therefore also carries
a plausible range (0.45x–2.2x of the point value) and a confidence grade
from the number of launched peers in its category (10+ high, 3–9 medium,
fewer low).

## Screening (who is on the board, and where everyone else went)

A protocol counts as pre-token when the snapshot records no token for it
(no CoinGecko id, no symbol, no market cap). From those, the screen removes
— in this order, each with its count on the dashboard's integrity strip —
wrapped/staked/bridged derivative categories (86), exchange house entries
(42), names marking a wrapped/staked product or an exchange brand (5),
versioned entries of another listing (11), and siblings of a launched brand
whose token is recorded on the parent listing (7). The official 40-protocol
watchlist is always included in full. Survivors are ranked by implied
value; the board holds the top 185 plus any watchlist protocol the cut
would have dropped (186 rows on this snapshot). The remaining 6 screened
candidates sit below the cut. Together with the 416 records that already
have a token, all 758 snapshot protocols are accounted for.
