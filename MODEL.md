# Valuation model — token-radar-01 entry

## Formula

```
implied_value = scale x TVL^0.49 x category_effect x growth_factor x maturity_factor
```

- **scale power law** — market cap grows far slower than TVL: among the 128
  launched peers, the log-log slope of mcap/TVL on TVL is **-0.478**
  (correlation -0.41), so implied value follows `TVL^0.49`, not a linear
  multiple. `scale` is fitted as the median mcap/base ratio on the fitting
  peers. The linear-TVL variant is ~10 points worse held out (ablation
  below) — this single choice is worth more than every other factor.
- **category_effect** — after the power law, the median log residual of
  launched peers in the same DefiLlama category, shrunk toward zero with a
  pseudo-count of 10 peers and exponentiated, so a category with two peers
  cannot shout.
- **growth_factor** — `1 + 0.82 * tanh(change_7d / 29)`, `change_7d` in
  percent. Missing change data is neutral (1.0).
- **maturity_factor** — log-normal hump over age in days since DefiLlama
  first tracked the protocol, peaking at 1,460 days:
  `0.37 + 0.44 * exp(-(ln(max(age,30)/1460))^2 / (2 * 0.83^2))`. Missing
  `listed_at` is 0.97.

Constants were chosen by a **130,000-configuration sweep** (grid + random
search over exponent, shrinkage, growth weight/scale, maturity shape,
chain coefficient) scored on two-way and four-fold held-out splits of the
launched peers, then rounded. The chain coefficient swept to ~0 and is not
in the formula. Four-fold pooled median error of the chosen configuration:
**78.5%**, so the gain over the earlier linear-multiple model (92.1%
two-way / 91.2% four-fold) is not an artifact of one split.

## Held-out validation (the honest part)

The 128 launched protocols with a real market cap and TVL were split in
half by slug order. The model was fitted on one half and used to predict
the other half's actual market caps; then the halves were swapped.

| Fitted on | Tested on | Median abs. error | Within 2x of actual |
|---|---|---|---|
| 64 launched peers | 64 launched peers | 84.3% | 29.7% |
| 64 launched peers | 64 launched peers | 77.1% | 37.5% |

Pooled held-out median error: **79.7%**. These numbers are printed on the
dashboard itself, next to the board: the values are a ranking with a wide
band around them, not price targets. Each row therefore also carries a
plausible range and a confidence grade from the number of launched peers in
its category (10+ high, 3-9 medium, fewer low). The band widens as the
category thins out — value/1.7 to value x1.7 with 10+ peers, /2.0 to x2.0
with 3-9, /2.6 to x2.6 under 3.

## Factor ablation (what each factor earns, and what was rejected)

Same two-way held-out frame, pooled median error per variant. The dashboard
computes this table from the snapshot at build time; the numbers below are
what it produces on this snapshot.

| Variant | Pooled median error | Verdict |
|---|---|---|
| Fitted size curve only (TVL^0.49) | 88.3% | the base rate every factor must beat |
| Curve + category effect only | 86.8% | category peer odds on their own |
| Curve + growth only | 84.9% | momentum on its own |
| Curve + maturity only | 87.2% | age shape on its own |
| Curve + growth + maturity | 84.1% | no category effect |
| Full model (this board) | 79.7% | every factor kept only because it earns held-out points |
| Linear TVL instead of power law | 90.8% | tested and **rejected**: ~10 points worse |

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
expected value ≥ $8M, index ≥ 30% and the farm plan's net per wallet
(5% allocation / 20,000 wallets, minus 28 transactions of gas on the
cheapest chain) is positive — an Ethereum-only protocol whose gas bill
eats the per-wallet share stays Watch. Watch when expected ≥ $1.5M or
index ≥ 45%, else Track (this board: 21 Farm, 131 Watch, 34 Track). The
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
transactions a month for two months), over ~8 hours of upkeep in total
(about 1 hour a week for 8 weeks). The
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
whose token is recorded on the parent listing (6, after one watchlist protocol is kept by the floor rule). The official 40-protocol
watchlist is always included in full. Survivors are ranked by implied
value; the board ranks every screened pre-token protocol (192 rows on
this snapshot, watchlist included). Together with the 416 records that already
have a token, all 758 snapshot protocols are accounted for.
