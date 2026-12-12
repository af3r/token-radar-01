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

The 128 launched protocols with a real market cap and TVL (15 further records
show a market cap of exactly 0 and are excluded as data errors) were split in
half by slug order. Multiples were fitted on one half and used to predict
the other half's actual market caps with the full formula; then the halves
were swapped.

| Fitted on | Tested on | Median abs. error | Within 2x of actual |
|---|---|---|---|
| 64 launched peers | 64 launched peers | 92.7% | 28.1% |
| 64 launched peers | 64 launched peers | 91.3% | 26.6% |

Pooled held-out median error: **92.1%**. These numbers are printed on the
dashboard itself, next to the board: the values are a ranking with a wide
band around them, not price targets. Each row therefore also carries a
plausible range and a confidence grade from the number of launched peers in
its category (10+ high, 3–9 medium, fewer low). The band widens as the
category thins out — value/1.7 to value×1.7 with 10+ peers, /2.0 to ×2.0
with 3–9, /2.6 to ×2.6 under 3 — because a thin category's multiple is
mostly the global median wearing a category label.

## Factor ablation (what each factor earns, and what was rejected)

Same two-way held-out frame, pooled median error per variant. The dashboard
computes this table from the snapshot at build time; the numbers below are
what it produces on this snapshot.

| Variant | Pooled median error | Verdict |
|---|---|---|
| Category multiples only | 91.2% | the base rate every factor must beat |
| + growth factor | 91.8% | kept: orders the board by momentum |
| + growth + maturity (this board) | 92.1% | kept: orders the board by age shape |
| + chain factor (+2% per extra chain, cap +8%) | 92.0% | tested and **rejected**: no gain |

Read plainly: all variants sit within about a point of each other, which at
n=128 is noise. The growth and maturity factors do not shrink held-out
error; they earn their place by ordering the board — a protocol growing
into its launch and one at the age where launches cluster should rank above
an otherwise identical shrinking or ancient one, and a multiples-only board
cannot express that. A grid over growth weight {0.4, 0.55, 0.7} × tanh
scale {35, 45, 60} in the same frame put the chosen (0.55, 45) mid-pack
(91.7–92.4% across the grid), so the parameters were left alone rather than
tuned to the test split. The chain factor, standard in radar-style models,
was given the same test and failed it, so it is not in the formula.

## Second layer: launch-propensity index, expected value, verdicts

The ranking answers "what would a launch be worth"; it does not ask whether
a launch is likely at all. The second layer estimates that cross-sectionally
from the snapshot itself. Universe: protocols with a recorded listing date,
excluding wrapped/staked/bridged derivative categories and exchange house
entries (they never launch a token of their own). Among that universe, the
share already recording a token rises steeply with tracked age:

| Tracked age | Already launched | Protocols |
|---|---|---|
| < 6 months | 27.8% | 72 |
| 6–12 months | 43.1% | 58 |
| 1–2 years | 42.6% | 141 |
| 2–4 years | 72.9% | 133 |
| 4+ years | 89.8% | 49 |

Each board row's **launch-propensity index** is the launched share of its
age-band × category cell, shrunk toward the age-band rate with a
pseudo-count of 10 so a two-protocol cell cannot shout, clamped to
[0.02, 0.95]; unknown age falls back to the overall launched share.
**Expected value** = implied value × index. The **verdict** is Farm when
expected value ≥ $8M and index ≥ 30%, Watch when expected ≥ $1.5M or
index ≥ 45%, else Track (this board: 29 Farm, 106 Watch, 51 Track). The
index never moves the ranking key; it only labels rows and can be sorted on.

Limitations, stated rather than buried: this is a cross-sectional index —
"protocols like this have usually launched by now" — not a life-table
probability. The snapshot records no launch dates (`listed_at` is when
DefiLlama started tracking, which understates true age for older
protocols), and survivorship cuts both ways. Held-out consistency check:
rates fitted on one half of the universe (slug parity), mean predicted index
compared with the other half's actual launched share band by band, both
directions — worst band deviation **16.6 percentage points**. That is the
honest precision of the index: a coarse tilt, useful for separating Farm
from Track, not a probability to three decimals.

## Farm-plan net-value step

Every farm plan ends with a verdict step that nets the economics to the
dollar under assumptions stated in the step itself: a 5% community
allocation of the expected launch value, shared by 20,000 qualifying
wallets, minus the plan's gas on the protocol's cheapest chain (~14
transactions a month for two months), over ~8 hours of weekly upkeep. The
step names its own sensitivity (halve the wallet count and the per-wallet
figure doubles). It is a sizing guide, not a promise; the 5% and 20,000 are
deliberately plain, round, and visible so a reader can substitute their own.

## Rank ranges

Each row also carries a rank range: the whole board re-ranked at every
row's plausible high (optimistic bound) and plausible low (pessimistic
bound). Because band width varies with category depth, thin-category rows
genuinely move under their bounds while anchored rows barely do. This is a
deterministic interval bound, not a statistical bootstrap, and the
dashboard labels it as such.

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
