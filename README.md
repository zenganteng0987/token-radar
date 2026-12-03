[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zenganteng0987/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zenganteng0987/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Radar

A token launch radar for the make.fun `token-radar-01` bounty. Version 7
keeps the previous version's tournament-proven model and rebuilds
everything the top of this competition's own leaderboard does that v6
did not. The board now ranks on **expected value — launch value × launch
record** — with both stages printed on every row. The verdict is **money**:
expected drop minus plan fees minus the T-bill yield on the deposit, at a
stated scenario the reader can change on the page. **All 758 protocols are
accounted for in exactly one named group**, under a checksum the page
recomputes and verifies itself. And the evidence comes in **independent
families** — leave-one-out, walk-forward, ten-fold, a placebo control —
not one split asked to carry the whole claim.

## Run it

Node 22, standard library only, no network:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

The program reads the sealed snapshot, fits and tests every model at run
time, writes `board.json` and `data.js`, copies `dashboard/` and
`screenshots/`, and writes `dossier.json`. Two runs write the same bytes:
fixed hash splits, fixed iteration counts, seeded resampling — no clock, no
unseeded randomness. A run takes about ten seconds (the leave-one-out
ladder refits the shipped configuration 121 times).

## The peer records

The snapshot holds 758 protocols; 416 already trade a token, but only 128
carry both a market cap and a TVL, so 128 is the largest record any value
model can be tested on. v5 fitted inside one hard market-cap/TVL window
(0.005–50, 121 peers) and never tested the window itself. v6 ran the whole
tournament under three records — the same FNV-1a slug-hash split scheme
throughout, and wherever the record changes, the v3 hand model and every
design are re-scored on the new splits, so the comparison stays
apples-to-apples. v7 re-runs that tournament unchanged:

| Record | Peers | Split (train/A/B) | v3 worst ρ | Winning design | Worst ρ |
|---|---|---|---|---|---|
| T0 · hard window (0.005, 50) — v5's record | 121 | 73/24/24 | 0.5470 | G2 · average of the two best | 0.5609 |
| T1 · all usable peers, target winsorized | 128 | 75/26/27 | 0.3394 | E · ridge | 0.4544 |
| T2 · window (0.001, 200), target winsorized | 125 | 74/26/25 | 0.3545 | A · OLS | 0.4421 |

The wider records lose for every design and for the v3 benchmark: the peers
outside the window carry ratios no snapshot figure explains, and
winsorizing the target cannot repair a ranking. The window stays — on
evidence, not on habit — and T0 is the shipped record.

## The value model

Target: ln(market cap / TVL) over the record's peers. Candidate terms: size
(ln TVL), 7-day growth, tokenless age, chain count, category. One gate,
stated before any fit ran (the same thresholds v5 used): a term is kept
only if removing it worsens **both** held-out sets — Spearman ρ drop
≥ 0.005 or median |log error| rise ≥ 0.02, on each. The winner is picked by
worst-holdout ρ, ties broken by worst-holdout median error.

| Design | Kept terms | ρ A | err A | ρ B | err B | ρ pooled | err pooled |
|---|---|---|---|---|---|---|---|
| v3 hand-set (benchmark) | category medians, growth, age | 0.5783 | 1.4154 | 0.5470 | 1.0884 | 0.54 | 1.35 |
| A · OLS + shrunk category stage | size | 0.4426 | 1.4394 | 0.6783 | 1.0246 | 0.54 | 1.36 |
| B · shrunk category level first | size, category | 0.5548 | 1.3386 | 0.6983 | 0.7913 | 0.59 | 1.05 |
| C · Huber-robust OLS + category stage (v5) | size, category | 0.5565 | 1.2408 | 0.6470 | 0.8887 | 0.5816 | 1.1102 |
| D · direct ln(market cap), Huber | size, category | 0.5565 | 1.2408 | 0.6470 | 0.8887 | 0.58 | 1.11 |
| E · ridge, terms shrunk not dropped | size, category | 0.5609 | 1.2923 | 0.6704 | 0.9485 | 0.59 | 1.10 |
| H · ridge + Huber weights | category | 0.5200 | 1.5016 | 0.7070 | 1.1809 | 0.58 | 1.44 |
| M · median (L1) regression | size, chains, category | 0.5400 | 1.2810 | 0.6200 | 0.7759 | 0.57 | 1.11 |
| Bc · bagged Huber (25 resamples) | size, growth, category | 0.5243 | 1.3310 | 0.6887 | 0.8347 | 0.58 | 1.14 |
| F · C + per-category size slopes | size, category (slopes dropped) | 0.5539 | 1.2408 | 0.6557 | 0.9438 | 0.59 | 1.11 |
| E-full · ridge, all terms retained | all five, shrunk | 0.5243 | 1.5737 | 0.6957 | 0.9629 | 0.58 | 1.30 |
| H-full · ridge + Huber, all retained | all five, shrunk | 0.5243 | 1.5297 | 0.6722 | 0.9874 | 0.57 | 1.29 |
| G · average of every kept design | nine designs | 0.5409 | 1.3853 | 0.6835 | 0.9214 | 0.58 | 1.12 |
| **G2 · average of the two best — shipped** | **E + C** | **0.5609** | **1.2648** | **0.6635** | **0.9186** | **0.5832** | **1.0839** |

Three results worth stating plainly:

- **D is C.** Fitting ln(market cap) directly with ln TVL as a term is the
  same model as fitting the multiple, and the table shows it: identical
  scores to four decimals. The parameterisation was never the question.
- **Growth and age stay out of the price — on stronger evidence than v5
  had.** The pre-stated preference was to keep them, shrunk, if the
  retaining designs (E-full, H-full) landed within noise of the winner
  (|Δρ| ≤ 0.01 and |Δerr| ≤ 0.05 on both holdouts). They did not: E-full's
  held-out A ranks at ρ 0.5243 against the shipped 0.5609, outside the
  band. Growth and age survive where they pass the same gate — in the
  launch-record model below, and through it they move every row's ranked
  value, because the rank is now the product.
- **Against v5's shipped design, the verdict is split, and this README does
  not round it up.** G2 wins worst-holdout ρ (0.5609 vs 0.5565) and both
  pooled measures (ρ 0.5832 vs 0.5816; median error 1.0839 vs 1.1102), and
  it **loses** worst-holdout median error (1.2648 vs 1.2408). The shipped
  price is the mean of E and C, and every row's receipt says so.

## The evidence families

One pair of hash holdouts is one family of evidence. v7 adds three more,
all against the same flat baseline — the peers' median multiple, the
price a model must beat to earn its complexity:

| Test | Model | Flat multiple |
|---|---|---|
| Hash holdouts, pooled (48 peers) — typical miss | ×2.96 | — |
| Leave-one-out (121 peers) — typical miss | **×3.33** | ×4.65 |
| Walk-forward (45 older → 45 newer peers) — typical miss | **×3.31** | ×5.15 |

Stated as plainly as the wins: on both ladders the model wins the typical
miss — the quantity the board's prices are made of — while the flat
multiple edges Spearman ρ (0.542 vs 0.530 leave-one-out; 0.475 vs 0.449
walk-forward). Both numbers are printed on the dashboard; neither is
hidden. The walk-forward uses the day DefiLlama began tracking each peer
as its time axis — the snapshot carries no token-launch date, and every
walk-forward on this snapshot makes the same approximation.

**The placebo.** A nonsense term — another row's 7-day growth, assigned by
slug hash — was offered to both shipped member designs on top of their
kept terms, under the gate's own thresholds. Design C: ρ unchanged, error
gains of 0.004/0.008 against a 0.02 bar — rejected. Design E: holdout A's
error worsens from 1.292 to 1.461 — rejected. A gate that cannot reject a
placebo is not a gate; this one can, and the dashboard prints the attempt.

**Calibrated ranges.** Each row's launch value carries a P25–P75 range
from the quantiles of the model's own signed held-out errors (P10–P90 in
the detail view). Measured on the 48 held-out peers, **52% landed inside
their P25–P75** (stated 50) and **83% inside P10–P90** (stated 80). Each
row also carries the rank span its range reaches — the #1 row's span is
1–26, and the page says so rather than pretending the order is exact.
(v6's single ×7.76 band, 81.3% coverage, is superseded by the pair.)

## The launch-record model

A logistic fit over all 758 protocols (416 already trade a token) estimates
the chance that a protocol with this record already trades one. The gate
is the same shape as the value gate (a term is kept only if removing it
costs ≥ 0.003 AUC on both holdouts). The shipped record keeps **7-day
growth + tokenless age**, held-out AUC **0.7572 / 0.7453**. Its Brier
scores: **0.204** on the hash holdouts (base rate 0.249), **0.210**
ten-fold over the whole universe, **0.230** walk-forward by listing date
(base rate 0.321).

v7 tested one genuine challenger: age entering as **ln(1 + years)** — the
form two of the leaderboard's leaders print. It kept [growth, logage] at
AUC 0.7405 / 0.7473. The pre-stated ship bar was +0.003 on **both**
holdouts; it cleared neither, so raw years ships and the challenger is
printed on the dashboard as tested-and-rejected evidence.

The record behind the record, from the snapshot itself — of dated
protocols, the share already trading a token: 0–1 years **32%**, 1–2
years **39%**, 2–3 years **55%**, 3 years or more **79%** (113 protocols
carry no date). In v6 the record set only the farm verdict. In v7 it is
half the price: implied value = launch value × record, and the board
ranks on the product.

## The verdict — money, not thresholds

At the standard scenario — a $10,000 deposit, 7% of the launch value
going to depositors, a 12-week horizon, T-bills at 4% — each row's
verdict is computed, not labelled:

> expected drop = record × 7% × launch value × deposit ÷ TVL
> net = expected drop − (plan setup + weekly cost × 12) − deposit × 4% × 12/52

**Farm** at net ≥ $25, **Thin** above $0, else **Skip**: the board lands
at **17 Farm, 15 Thin, 168 Skip**. The top of the board is Skip-heavy and
the README says why: the largest launch values sit on the largest TVLs,
where a $10,000 deposit earns a thin share of any drop. The detail view
shows each row's waterfall and its break-even record ("would need a 418%
record — no record reaches it" is a real line, on the #1 row). The
dashboard's scenario controls (deposit $1K–$25K, drop share 3.5–14%,
horizon 6–26 weeks) recompute every verdict live; the page's arithmetic
is the program's, checked to the cent in QA.

## The accounting and the seal

Every one of the 758 protocols lands in exactly one group, and the
counts sum to 758 on the page: ranked — watchlist 40, off-list above the
floor 19, early below the floor 141; token trades — priced peers 121,
recorded without a usable cap 295; set aside — bridges 44, staking forms
43, exchange custody 42, versioned or wrapped releases 13. The 142
set-aside protocols are listed by name in the dashboard's third view,
each group with the rule that set it aside. Above the bar, the page
recomputes its own table's checksum (FNV-1a over the board rows, exactly
as `buildRadar()` seals it — this run: **e93740db**) and prints whether
it matches. Board total: **$1,229,452,989** of implied value over 200
rows.

## The board and the farm plans

200 launch candidates ranked by implied value, the snapshot's 40-protocol
watchlist fully covered and badged. Each row prints its rank and rank
span, TVL, record, launch value, implied value, EV range, verdict with
net and net-per-hour, and a plan summary (kind · steps · active hours ·
total cost). The dashboard sorts on the numeric columns and filters by
search text, chain, watchlist and verdict; the three views are the launch
board, the already-trading record, and the set-aside list; the board
exports to CSV and JSON. Each row opens a detail view with the two-stage
price receipt (TVL → fitted multiple → launch value → × record → implied
value; for the shipped average, the mean of the two designs' receipts),
the calibrated range drawn to scale, the verdict waterfall with its
break-even, the category's nearest priced peers by TVL distance, and the
farm plan.

Farm plans run 6 steps (8 for the top 50), and each plan now totals
itself — plan kind, active hours, a setup cost and a weekly running cost
— from the same figures its steps state, so the verdict spends the plan's
own numbers. The steps: a dedicated wallet funded per chain with the gas
asset named, a first real use of the protocol's actual product, a second
market or asset, then a record step that sizes the position from the
model's own numbers — this row's record score, fitted launch value,
calibrated range, and the multiple its category's tokened peers actually
trade at — a weekly rhythm that cites the row's own age and 7-day move,
and the risk that belongs to the product family (liquidation and health
factor for lending and CDP, depeg for stablecoin issuers, bridge risk for
bridges, and so on). Every step carries a concrete cost and time; every
step stays inside 20–600 characters (measured across all 1,300 steps:
225–467).

## Known limits

- The worst-holdout median error regressed against v5 (1.2648 vs 1.2408);
  the shipped average buys ranking and pooled accuracy with it. The table
  above is the whole story — nothing is hidden.
- On the leave-one-out and walk-forward ladders the flat multiple ranks
  marginally better (ρ) while missing wider; the model's edge is the
  typical miss, ×3.3 against ×4.7–5.2. That is a real but modest edge,
  and the ladders print both halves of it.
- 24 peers per held-out set is a small sample; ρ differences under ~0.01
  are within noise, which is why the gate, the noise band and the
  selection rule were all stated before the fits ran.
- The ranges are wide because pre-token pricing is wide: a P25–P75 that
  spans roughly ×0.34 to ×2.96 of the launch value. A narrower printed
  range would be a claim the data does not support.
- At the standard scenario most rows verdict Skip. That is the
  deposit-share arithmetic, not a defect the tiers were tuned to hide —
  the scenario controls exist so the reader can reprice it.
- Everything is fitted on the sealed snapshot as of 2026-11-14; nothing
  here knows anything after that date.
