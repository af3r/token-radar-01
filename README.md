# Token Launch Radar

![make.fun competition](https://make.fun/badge/token-radar-01.svg)
![rank](https://make.fun/badge/token-radar-01/af3r/token-radar-01/rank.svg)
![reward](https://make.fun/badge/token-radar-01/af3r/token-radar-01/reward.svg)

An entry for [Build the best token launch radar](https://make.fun/c/token-radar-01) on make.fun.

It reads the sealed DefiLlama snapshot, works out which protocols still record
no token of their own (and are not a wrapped or staked product of one that
trades), and ranks them by what their launch would be worth:
`scale × TVL^0.49 × category effect × growth factor × maturity factor` — a
fitted scale power law (market cap grows far slower than TVL; the linear
variant is ~10 points worse held out) with shrunk category residual
effects. Constants come from a 130,000-configuration sweep scored on
held-out splits; pooled held-out median error is 79.7%. The factor
ablation is published on the board itself, and a
second layer adds a launch-propensity index — the launched share of
similar-age, same-category protocols — so every row carries an expected
value and a Farm / Watch / Track verdict next to its rank range. The values
are a ranking, not a price target.

`main.ts` (Node, standard library only, no network) writes `board.json`
(192 rows: every screened pre-token protocol ranked, the full 40-protocol watchlist included), copies the static
offline `dashboard/` (the ranked board first, with peer-odds and
Farm / Watch / Track verdicts; a launched-peers tab separating live tokens
and checking the model against them; per-protocol detail views with costed
farm plans; then the evidence: validation, ablation, peer-odds bands),
and generates `dossier.json` with the official `vendor/makefun-board.ts`.
Every one of the 758 snapshot protocols is accounted for on the board,
including the ones screened out and why. See `MODEL.md` for the model,
the screening rules, and the validation numbers.

Licensed under the MIT License.
