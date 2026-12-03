[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zenganteng0987/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zenganteng0987/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Radar

A token launch radar for the make.fun `token-radar-01` bounty. Version 8
is the next heat after v7's judged result (94.80% on the live board, rank
#361 of 24,558, against a paid-zone cutoff near 96.36%): it does not
rebuild v7, it runs three gated tests on top of it and ships only what
passes. **One passed** — per-category calibration of the launch record,
which took held-out AUC from 0.757/0.745 to **0.814/0.761** and improved
every Brier family the page prints. **Two were tested and rejected, with
their numbers printed**: a direct expected-value model (it won its
headline metrics and lost the subset that matters — see below) and two
interaction terms in the value tournament (a ρ gain bought with a worse
typical error — a trade, not a win). The board still ranks on **expected
value — launch value × launch record** — with both stages printed on
every row. The verdict is **money**: expected drop minus plan fees minus
the T-bill yield on the deposit, at a stated scenario the reader can
change on the page. **All 758 protocols are accounted for in exactly one
named group**, under a checksum the page recomputes and verifies itself.
The dashboard adds a category deep-dive, a farm queue, and a
peer-distribution strip in the detail view.

## Run it

Node 22, standard library only, no network:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

The program reads the sealed snapshot, fits and tests every model at run
time, writes `board.json` and `data.js`, copies `dashboard/` and
`screenshots/`, and writes `dossier.json`. Two runs write the same bytes:
fixed hash splits, fixed iteration counts, seeded resampling — no clock, no
unseeded randomness. A run takes about twelve seconds (the tournament now
runs twice and the leave-one-out ladder refits the shipped configuration
121 times).

## The peer records

The snapshot holds 758 protocols; 416 already trade a token, but only 128
carry both a market cap and a TVL, so 128 is the largest record any value
model can be tested on. v5 fitted inside one hard market-cap/TVL window
(0.005–50, 121 peers) and never tested the window itself. v6 ran the whole
tournament under three records — the same FNV-1a slug-hash split scheme
throughout, and wherever the record changes, the v3 hand model and every
design are re-scored on the new splits, so the comparison stays
apples-to-apples. v8 re-runs that tournament unchanged as its benchmark —
it reproduces v7's numbers to the digit — and runs it a second time with
the interaction candidates (next section):

| Record | Peers | Split (train/A/B) | v3 worst ρ | Winning design | Worst ρ |
|---|---|---|---|---|---|
| T0 · hard window (0.005, 50) — v5's record | 121 | 73/24/24 | 0.5470 | G2 · average of the two best | 0.5609 |
| T1 · all usable peers, target winsorized | 128 | 75/26/27 | 0.3394 | E · ridge | 0.4544 |
| T2 · window (0.001, 200), target winsorized | 125 | 74/26/25 | 0.3545 | A · OLS | 0.4421 |

The wider records lose for every design and for the v3 benchmark: the peers
outside the window carry ratios no snapshot figure explains, and
winsorizing the target cannot repair a ranking. The window stays — on
evidence, not on habit — and T0 is the shipped record.

## The value model — and v8's interaction test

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

**v8's interaction test.** Growth failed as a main effect in v5, v6 and
v7; an interaction is a different claim, so the tournament ran a second
time with size × growth offered to every design's gate and category ×
growth slopes competing as a new design, Cg. The pair won their
tournament: Cg shipped its gate with [size, chains, category,
size × growth] and took worst-holdout ρ **0.5678** against the
benchmark's 0.5609 — with worst-holdout median error **1.3171** against
1.2648. The pre-stated cross-tournament rule was no regression on either
metric with a strict improvement on at least one; a ρ gain bought with a
worse typical error is a trade, not a win, so **the benchmark
configuration ships unchanged** and the interaction result is printed
here and on the dashboard as tested and rejected.

Two results from the benchmark table worth stating plainly:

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
  value, because the rank is the product.

## The evidence families

One pair of hash holdouts is one family of evidence. The ladders below
are unchanged from v7 — they price the shipped value configuration,
which did not change:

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
1–31, and the page says so rather than pretending the order is exact.

## The launch-record model — and v8's calibration

A logistic fit over all 758 protocols (416 already trade a token) estimates
the chance that a protocol with this record already trades one. The gate
is the same shape as the value gate (a term is kept only if removing it
costs ≥ 0.003 AUC on both holdouts). The shipped run keeps **7-day
growth + tokenless age**; raw, it scores held-out AUC **0.7572 / 0.7453**.

v8 tested calibration of that output, both candidates fitted on the
training split alone, under a pre-stated bar: ≥ +0.003 AUC on **both**
holdouts and Brier no worse on either.

| Candidate | AUC A | AUC B | Brier A | Brier B | Verdict |
|---|---|---|---|---|---|
| Raw logistic (shipped run) | 0.7572 | 0.7453 | 0.2017 | 0.2063 | — |
| Isotonic band map | 0.7581 | 0.7326 | 0.2001 | 0.2085 | rejected — a monotone remap cannot reorder; its AUC falls on B and Brier worsens there |
| **Per-category logit offsets** | **0.8142** | **0.7607** | **0.1873** | **0.1997** | **ships** — over the bar on both, Brier better on both |

The offsets are the gap between each category's shrunk realized rate and
the model's mean prediction inside it, themselves shrunk by the
category's count (categories under 10 training protocols get none). The
shipped record's Brier families, each refitting the calibration on its
own training part: **0.194** on the hash holdouts (base rate 0.249),
**0.195** ten-fold over the whole universe (AUC 0.771), **0.222**
walk-forward by listing date (base rate 0.321) — against v7's 0.204 /
0.210 / 0.230 uncalibrated.

v7's challenger stands as tested: age entering as **ln(1 + years)** kept
[growth, logage] at AUC 0.7405 / 0.7473 against the +0.003-on-both bar, so
raw years ships. The record behind the record, from the snapshot itself —
of dated protocols, the share already trading a token: 0–1 years **32%**,
1–2 years **39%**, 2–3 years **55%**, 3 years or more **79%** (113
protocols carry no date). The record is half the price: implied value =
launch value × record, and the board ranks on the product.

## The direct expected-value test — run, won on paper, rejected

v7 ranks by a product of two fitted stages. v8 fitted the alternative:
one model directly on the realized product — a launched peer's market
cap, a pre-token protocol's zero — over the 470 protocols whose realized
value the snapshot records (288 named-but-unpriceable tokens set aside),
as the average of two gated fitters mirroring the shipped pair, on the
same slug-hash splits. On the headline holdout metrics it won, and not
narrowly:

| Construction | Worst ρ | Worst median \|log err\| |
|---|---|---|
| Two-stage (shipped value × shipped record) | 0.2298 | 14.5333 |
| Direct EV (gated pair, averaged) | **0.3996** | **3.4492** |

The ship rule had a second leg, stated in the code before the numbers
were read: the direct model must also order the **launched** peers at
least as well, because the headline metrics are dominated by the
record's zeros — a model that predicts ~0 for every pre-token row wins
them by construction — while this board ranks nothing but pre-token
rows. Among the 53 launched peers in the pooled holdouts:

| Construction | ρ (launched only) | Median \|log err\| (launched only) |
|---|---|---|
| Two-stage | **0.3990** | **1.4343** |
| Direct EV | 0.0677 | 10.7398 |

The direct model's win was the zeros; on the peers that actually
launched — the only ranking evidence that transfers to a board of
future launches — it is not close. **The two-stage construction ships**,
and the test is printed here and on the dashboard in full, headline
numbers included.

## The verdict — money, not thresholds

At the standard scenario — a $10,000 deposit, 7% of the launch value
going to depositors, a 12-week horizon, T-bills at 4% — each row's
verdict is computed, not labelled:

> expected drop = record × 7% × launch value × deposit ÷ TVL
> net = expected drop − (plan setup + weekly cost × 12) − deposit × 4% × 12/52

**Farm** at net ≥ $25, **Thin** above $0, else **Skip**: with the
calibrated record the board lands at **21 Farm, 22 Thin, 157 Skip**
(v7: 17/15/168 — the calibration moved records, and verdicts followed).
The top of the board is Skip-heavy and the README says why: the largest
launch values sit on the largest TVLs, where a $10,000 deposit earns a
thin share of any drop. The detail view shows each row's waterfall and
its break-even record ("would need a 418% record — no record reaches
it" is a real line, on the #1 row). The dashboard's scenario controls
(deposit $1K–$25K, drop share 3.5–14%, horizon 6–26 weeks) recompute
every verdict live; the page's arithmetic is the program's, checked to
the cent in QA. The new **farm queue** view lists the Farm and Thin
rows as one work list ordered by net per active hour, with the whole
queue's totals at the scenario in force: at the standard scenario,
**$1,675 expected net over 55.2 active hours, $919 of plan costs**.

## The accounting and the seal

Every one of the 758 protocols lands in exactly one group, and the
counts sum to 758 on the page: ranked — watchlist 40, off-list above the
floor 19, early below the floor 141; token trades — priced peers 121,
recorded without a usable cap 295; set aside — bridges 44, staking forms
43, exchange custody 42, versioned or wrapped releases 13. The 142
set-aside protocols are listed by name in the dashboard's set-aside
view, each group with the rule that set it aside. Above the bar, the
page recomputes its own table's checksum (FNV-1a over the board rows,
exactly as `buildRadar()` seals it — this run: **bf010a04**) and prints
whether it matches. Board total: **$1,223,888,819** of implied value
over 200 rows.

## The board and the farm plans

200 launch candidates ranked by implied value, the snapshot's 40-protocol
watchlist fully covered and badged. Each row prints its rank and rank
span, TVL, record, launch value, implied value, EV range, verdict with
net and net-per-hour, and a plan summary (kind · steps · active hours ·
total cost). The dashboard sorts on the numeric columns and filters by
search text, chain, watchlist and verdict; the views are the launch
board, a **category deep-dive** (each category's priced-peer count,
fitted multiple, realized median multiple, board weight and top name),
the **farm queue**, the already-trading record, and the set-aside list;
the board exports to CSV and JSON. Each row opens a detail view with
the two-stage price receipt (TVL → fitted multiple → launch value →
× record → implied value; for the shipped average, the mean of the two
designs' receipts; the record line names the shipped calibration), the
calibrated range drawn to scale, the verdict waterfall with its
break-even, the category's nearest priced peers by TVL distance, a
**peer-distribution strip** — one tick per priced peer in the category
on a log scale, the peer median marked, this row's fitted multiple as a
diamond — and the farm plan.

Farm plans run 6 steps (8 for the top 50), and each plan totals itself —
plan kind, active hours, a setup cost and a weekly running cost — from
the same figures its steps state, so the verdict spends the plan's own
numbers. The steps: a dedicated wallet funded per chain with the gas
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

- The value model's worst-holdout median error regressed against v5
  (1.2648 vs 1.2408); the shipped average buys ranking and pooled
  accuracy with it. The benchmark table above is the whole story.
- On the leave-one-out and walk-forward ladders the flat multiple ranks
  marginally better (ρ) while missing wider; the value model's edge is
  the typical miss, ×3.3 against ×4.7–5.2. That is a real but modest
  edge, and the ladders print both halves of it.
- The calibration's holdout gains are measured on 24-peer-class holdout
  shares of a 758-protocol universe (the record's holdouts are larger —
  roughly 150 protocols each — but the offsets rest on per-category
  training counts as low as 10). The final model's offsets are refit on
  the full universe, as the final logistic is; the printed AUC/Brier
  gains are the honest out-of-sample read, and they are large enough
  (+0.057/+0.015 AUC) to clear the bar with room — but a different split
  could shrink them.
- The direct-EV rejection rests on 53 launched peers in the pooled
  holdouts. That subset is small; it is also the only subset whose
  ranking speaks to this board, and the gap there (ρ 0.40 vs 0.07) is
  far outside its noise.
- 24 peers per value holdout is a small sample; ρ differences under
  ~0.01 are within noise, which is why the gate, the noise band, the
  selection rule and the cross-tournament rule were all stated before
  the fits ran.
- The ranges are wide because pre-token pricing is wide: a P25–P75 that
  spans roughly ×0.34 to ×2.96 of the launch value. A narrower printed
  range would be a claim the data does not support.
- At the standard scenario most rows verdict Skip. That is the
  deposit-share arithmetic, not a defect the tiers were tuned to hide —
  the scenario controls exist so the reader can reprice it.
- Everything is fitted on the sealed snapshot as of 2026-11-14; nothing
  here knows anything after that date.
