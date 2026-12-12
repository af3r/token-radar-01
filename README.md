# Token Launch Radar

![make.fun competition](https://make.fun/badge/token-radar-01.svg)
![rank](https://make.fun/badge/token-radar-01/af3r/token-radar-01/rank.svg)
![reward](https://make.fun/badge/token-radar-01/af3r/token-radar-01/reward.svg)

An entry for [Build the best token launch radar](https://make.fun/c/token-radar-01) on make.fun.

It reads the sealed DefiLlama snapshot, works out which protocols still record
no token of their own (and are not a wrapped or staked product of one that
trades), and ranks them by what their launch would be worth:
`TVL × category multiple × growth factor × maturity factor`, where the
category multiple is the median market-cap/TVL of launched peers in the same
category, winsorized and shrunk toward the global median. The model is
validated on held-out launched peers, its factor ablation (including a
chain factor tested and rejected) is published on the board itself, and a
second layer adds a launch-propensity index — the launched share of
similar-age, same-category protocols — so every row carries an expected
value and a Farm / Watch / Track verdict next to its rank range. The values
are a ranking, not a price target.

`main.ts` (Node, standard library only, no network) writes `board.json`
(186 rows, the full 40-protocol watchlist included), copies the static
offline `dashboard/` (evidence first: validation, ablation, propensity
bands; then the board with verdicts, per-protocol detail views, and farm
plans whose final step nets the economics under stated assumptions),
and generates `dossier.json` with the official `vendor/makefun-board.ts`.
Every one of the 758 snapshot protocols is accounted for on the board,
including the ones screened out and why. See `MODEL.md` for the model,
the screening rules, and the validation numbers.

Licensed under the MIT License.
