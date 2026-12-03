[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zenganteng0987/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zenganteng0987/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Radar

A token launch radar for the make.fun `token-radar-01` bounty. **Version
15 is the v11 artifact with four presentation passes folded in.**
Nothing priced, ranked or verdicted changes — the board is
byte-for-byte v11's (and v10's, and v9's) board, checksum **b866d7f4**.
What v15 adds is presentation only: the **mobile board repair** (v12 —
the board's columns refit to phone widths, the desktop page
untouched), the **text polish** (v13 — orphan lines ended, figures
made tabular, label spacing unified), the **professional pass** (v14 —
AA contrast, keyboard-complete controls, designed empty states, head
craft) and **set-aside name integrity** (v15 — every set-aside name
glued to its TVL, names in ink). The log is also completed: v11's dev
heat read **91.97%**, printed below as the dev heat it is; its
leaderboard settling was not separately readable when v15 was built,
so no place is printed for it. v12–v14 were built and measured but
never submitted or heated — the log marks them folded into v15. The
rest of this README is v10's account of the entry, unchanged except
where those results have since landed.

Version 10
built on v9 (submitted; its dev heat read 90.53% in the end) and ran
the two model angles the series had not tried, each
under the same pre-stated gates, each printed in full. **Neither
shipped.** A **stacked ranking** — a ridge meta-learner over the two
stages' own outputs, fitted on cross-fitted predictions — cut the
worst-holdout typical error (×6.34 → ×4.66) but wrecked the ordering
(worst-holdout ρ 0.5896 → **0.3626**) and captured less realized value
in the top 20 on both holdouts: refused. An **imputation-widened peer
set** turned out to have nothing to impute: TVL is never missing in
this snapshot — the 288 unusable tokened rows are missing their
**market cap**, and imputing the cap would train the value model on
its own target's predictions. What ships instead is evidence, twice:
a **verdict-stability grid** (every row's money verdict recomputed
over 27 scenarios, its counts printed in its receipt) and a
**development log** (v3 → v11, one line per version, with the
platform's own judged rates where they exist). The shipped
construction is v9's, unchanged — winsorized value pair, calibrated
record, downside-adjusted ranking, broadsheet edition — and the board
it prices is byte-for-byte v9's board (checksum **b866d7f4**). The
verdict is still **money**: expected drop minus plan fees minus the
T-bill yield on the deposit, at a stated scenario the reader can
change on the page. **All 758 protocols are accounted for in exactly
one named group**, under a checksum the page recomputes and verifies
itself.

## Run it

Node 22, standard library only, no network:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

The program reads the sealed snapshot, fits and tests every model at run
time, writes `board.json` and `data.js`, copies `dashboard/` and
`screenshots/`, and writes `dossier.json`. Two runs write the same bytes:
fixed hash splits, fixed iteration counts, seeded resampling — no clock,
no unseeded randomness. A run takes about thirteen seconds (the
tournament runs twice, the challengers refit their constructions, the
leave-one-out ladder refits the shipped configuration 121 times, and
the stack cross-fits its value leg over five folds, twice).

## The peer records

The snapshot holds 758 protocols; 416 already trade a token, but only 128
carry both a market cap and a TVL, so 128 is the largest record any value
model can be tested on. v5 fitted inside one hard market-cap/TVL window
(0.005–50, 121 peers) and never tested the window itself. v6 ran the whole
tournament under three records — the same FNV-1a slug-hash split scheme
throughout, and wherever the record changes, the v3 hand model and every
design are re-scored on the new splits, so the comparison stays
apples-to-apples. v9 re-runs that tournament unchanged as its benchmark —
it reproduces v7's and v8's numbers to the digit — and runs it a second
time with the interaction candidates (see v8's interaction test, carried
below):

| Record | Peers | Split (train/A/B) | v3 worst ρ | Winning design | Worst ρ |
|---|---|---|---|---|---|
| T0 · hard window (0.005, 50) — v5's record | 121 | 73/24/24 | 0.5470 | G2 · average of the two best | 0.5609 |
| T1 · all usable peers, target winsorized | 128 | 75/26/27 | 0.3394 | E · ridge | 0.4544 |
| T2 · window (0.001, 200), target winsorized | 125 | 74/26/25 | 0.3545 | A · OLS | 0.4421 |

The wider records lose for every design and for the v3 benchmark: the peers
outside the window carry ratios no snapshot figure explains, and
winsorizing the target cannot repair a ranking. The window stays — on
evidence, not on habit — and T0 is the shipped record.

**v10 closes the peer-set question.** The natural next widening was
imputation: fit the missing leg on the complete peers and admit the
rest at a discount. The snapshot's own counts answer it. Every one of
the 758 protocols records a TVL — the TVL-imputation set is **empty**.
The 288 tokened rows the record cannot use are missing the other leg:
272 record no market cap at all and 16 record zero. A market cap is
the value model's *target* (ln cap / TVL); imputing it from a model
fitted on the complete peers and then training the value pair on
those rows would fit the pair to the imputation model's predictions —
the target fabricated by the test itself, evidence of nothing. So no
widening ships, at any weight, and the reason is printed here and on
the dashboard rather than left as an untested assumption: the
121-peer record is the whole of the usable record by the snapshot's
construction.

## The value model — benchmark, interaction test, and v9's two tests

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
| **G2 · average of the two best — benchmark** | **E + C** | **0.5609** | **1.2648** | **0.6635** | **0.9186** | **0.5832** | **1.0839** |

**v8's interaction test (carried).** Growth failed as a main effect in v5,
v6 and v7; an interaction is a different claim, so the tournament ran a
second time with size × growth offered to every design's gate and
category × growth slopes competing as a new design, Cg. The pair won their
tournament: Cg shipped its gate with [size, chains, category,
size × growth] and took worst-holdout ρ **0.5678** against the
benchmark's 0.5609 — with worst-holdout median error **1.3171** against
1.2648. The pre-stated cross-tournament rule was no regression on either
metric with a strict improvement on at least one; a ρ gain bought with a
worse typical error is a trade, not a win, so **the benchmark
configuration stood** and the interaction result is printed here and on
the dashboard as tested and rejected.

**v9's value tests.** Two last untried angles, gated against the
benchmark configuration above under the same no-regression rule (no
worse on either worst-holdout metric, strictly better on one):

- **Median (L1) regression as an ensemble member.** Design M alone
  scored worst-holdout ρ 0.5400 / error 1.2810. The three-model average
  G2 + M scored ρ A 0.5565 / B 0.6835, worst ρ **0.5565** (regresses
  against 0.5609) with worst error 1.2372 (improves against 1.2648).
  A trade, not a win — **refused**, and the benchmark's own lesson
  repeats: the L1 member's holdout-A ranking is what the average
  cannot afford.
- **Winsorized target.** Designs C and E refit with the target clipped
  at the training split's own 5th/95th percentiles (bounds −4.135 /
  −0.362 in log space). The pair scored ρ A 0.5565 / B 0.6635, worst ρ
  **0.5609** — exactly the benchmark's — with worst error **1.2599**,
  strictly better than 1.2648. No regression and one strict
  improvement: **the winsorized pair ships** and prices the board. Its
  pooled holdout read is ρ 0.5759 / median error 1.1619 (×3.20 typical
  miss), against the benchmark's 0.5832 / 1.0839 (×2.96) — the pooled
  leg is worse, stated plainly; the gate the series stated in advance
  is the worst-holdout pair, and on that pair the clipped fits win.
  The ladders below price the shipped pair and carry the same tension.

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

After v9, the value stage's untried list was empty: five tournaments
(T0–T2 records, interactions, ensembles of two and three, bagging,
winsorized targets) all land at worst-holdout ρ ≈ 0.56, and the two
strict improvements found in nine versions were ensemble averaging (v6)
and target clipping (v9). v10's two tests (below) attack the
combination and the peer set rather than the stage itself, and both
fail their gates — the stage is not declared closed by fiat; it is
closed by exhaustion, with the full history printed above.

## v10's two tests — the combination and the peer set

**The stacked ranking.** Every version so far has combined the two
stages by a fixed product (v9: value × record × downside factor). v10
fitted the combination instead: a ridge meta-learner (λ 3, on
standardized features) over the value model's log multiple, the
record's logit, size and the downside factor, targeted at the peers'
realized ln market cap. Its training features are **cross-fitted** —
five hash folds over the train peers, each fold's value leg priced by
the shipped configuration fitted on the other four — so no peer's
feature comes from a model that saw it; the record leg is the shipped
train fit for both constructions, so the comparison is between two
ways of combining, not two records. The gate, stated in the code
before the numbers: no worse on worst-holdout ρ **and** worst-holdout
median |log err| of the implied EV, strictly better on one, and
top-20 realized capture at least the shipped construction's on
**both** holdouts.

| Construction | ρ A | ρ B | err A | err B | Capture A | Capture B |
|---|---|---|---|---|---|---|
| Shipped product (value × record × factor) | 0.5896 | 0.7609 | 1.2485 | 1.8466 | $2,215,922,750 | $3,138,018,865 |
| Stacked meta-learner | 0.3626 | 0.5661 | 1.5400 | 1.0978 | $2,169,266,558 | $3,104,241,044 |

The stack is a better *estimator* and a worse *ranking*: its worst
typical error improves (×6.34 → ×4.66) because the meta-learner pulls
extreme products toward the realized mean — and that same shrinkage
scrambles the order the board exists to publish (ρ falls on both
holdouts) and captures less where capture is counted. The gate
refuses trades: **the shipped product ships**, and the stack is
printed here and on the dashboard as tested and rejected.

**The widened peer set** is answered in *The peer records* above: the
imputation set is empty, because the missing leg is the target
itself. Together with v6's raw widening (every design degraded) the
peer set has now been attacked from both directions — more rows raw,
more rows imputed — and the 121-peer window record stands as the
whole of what this snapshot can teach a value model.

## The evidence families

One pair of hash holdouts is one family of evidence. The ladders below
price the **shipped winsorized pair** — unchanged in v10, because the
shipped configuration did not change:

| Test | Model | Flat multiple |
|---|---|---|
| Hash holdouts, pooled (48 peers) — typical miss | ×3.20 | — |
| Leave-one-out (121 peers) — typical miss | ×3.41 | ×4.65 |
| Walk-forward (45 older → 45 newer peers) — typical miss | ×3.30 | ×5.15 |

Stated as plainly as the wins: on both ladders the model wins the typical
miss — the quantity the board's prices are made of — while the flat
multiple edges Spearman ρ (0.542 vs 0.533 leave-one-out; 0.475 vs 0.449
walk-forward). Both numbers are printed on the dashboard; neither is
hidden. The leave-one-out miss also moved the wrong way against v8's
unclipped pair (×3.33 → ×3.41): clipping helps the worst-holdout error
leg it was gated on and costs a little on the leave-one-out leg, and the
README prints both. The walk-forward uses the day DefiLlama began
tracking each peer as its time axis — the snapshot carries no
token-launch date, and every walk-forward on this snapshot makes the
same approximation.

**The placebo.** A nonsense term — another row's 7-day growth, assigned by
slug hash — was offered to both shipped member designs on top of their
kept terms, under the gate's own thresholds. Design C: ρ unchanged, error
gains of 0.003/0.007 against a 0.02 bar — rejected. Design E: holdout A's
error worsens from 1.301 to 1.371 — rejected. A gate that cannot reject a
placebo is not a gate; this one can, and the dashboard prints the attempt.

**Calibrated ranges.** Each row's launch value carries a P25–P75 range
from the quantiles of the model's own signed held-out errors (P10–P90 in
the detail view). Measured on the 48 held-out peers, **52% landed inside
their P25–P75** (stated 50) and **83% inside P10–P90** (stated 80). Each
row also carries the rank span its range reaches — the #1 row's span is
1–36, and the page says so rather than pretending the order is exact.

## The launch-record model — v8's calibration, v9's three tests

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
| **Per-category logit offsets** | **0.8142** | **0.7607** | **0.1873** | **0.1997** | **ships (v8)** — over the bar on both, Brier better on both |

The offsets are the gap between each category's shrunk realized rate and
the model's mean prediction inside it, themselves shrunk by the
category's count (categories under 10 training protocols get none). The
shipped record's Brier families, each refitting the calibration on its
own training part: **0.194** on the hash holdouts (base rate 0.249),
**0.195** ten-fold over the whole universe (AUC 0.771), **0.222**
walk-forward by listing date (base rate 0.321) — against v7's 0.204 /
0.210 / 0.230 uncalibrated.

v9 then ran three challengers against that shipped construction, all
fitted on the training split only, under the same bar:

| Challenger | AUC A | AUC B | Brier A | Brier B | Verdict |
|---|---|---|---|---|---|
| Category × age-band offsets | 0.8115 | 0.7616 | 0.1888 | 0.1993 | passed the gate vs raw, **did not displace** — its worst-holdout Brier gain (0.00697) beat the category offsets' (0.00657) by less than the pre-stated 0.001 displacement margin; the simpler construction stands |
| Recency weighting, half-life 365d | 0.7943 | 0.7627 | 0.1957 | 0.2033 | rejected — AUC A under the +0.003 bar at every half-life (730d: 0.8100/0.7655; 1461d: 0.8134/0.7634) |
| Boosted stumps (160 rounds) | 0.7157 | 0.6716 | 0.2141 | 0.2276 | rejected on every leg — and its walk-forward Brier 0.271 loses to the logistic's 0.222 |

The record that ships in v10 is therefore v8's: **gated logistic +
category offsets**, and the dashboard prints all three tests with their
numbers. v7's challenger also stands as tested: age entering as
**ln(1 + years)** kept [growth, logage] at AUC 0.7405 / 0.7473 against
the +0.003-on-both bar, so raw years ships. The record behind the record,
from the snapshot itself — of dated protocols, the share already trading
a token: 0–1 years **32%**, 1–2 years **39%**, 2–3 years **55%**, 3 years
or more **79%** (113 protocols carry no date). The record is half the
price: implied value = launch value × record × the downside factor
below, and the board ranks on that product.

## The ranking test — v9's second ship

v5–v8 ranked on the plain product. v9 tested a risk-adjusted ordering:
each row's product scaled by a **downside factor** — the P25/P50 of the
shipped model's signed held-out residuals inside the row's category
(global factor 0.466; category factors shrunk toward it by count,
spanning 0.409–0.611 across the board's 34 categories). The pre-stated gate:
the adjusted top-20 must capture more **realized** value than the plain
top-20 on **both** holdouts.

| Holdout | Plain top-20 capture | Adjusted top-20 capture | Δ |
|---|---|---|---|
| A | $2,204,497,329 | $2,215,922,750 | **+0.52%** |
| B | $3,132,355,622 | $3,138,018,865 | **+0.18%** |

More on both: **the adjusted product ships as the ranking key** (the
board's `implied_value_usd`), and every receipt prints the plain product
beside it as the cross-check, with the row's own factor on its own line.
The margins are small and the README says so; the gate was stated before
the numbers were read, and it is the same gate shape that rejected
larger-looking wins elsewhere in this series. v10's stack (above) was
gated against this adjusted construction, not against the plain
product — the bar it failed is the shipped one.

## The direct expected-value test — run, won on paper, rejected

v7 ranks by a product of two fitted stages. v8 fitted the alternative:
one model directly on the realized product — a launched peer's market
cap, a pre-token protocol's zero — over the 470 protocols whose realized
value the snapshot records (288 named-but-unpriceable tokens set aside),
as the average of two gated fitters mirroring the shipped pair, on the
same slug-hash splits. v9 re-ran it against the new shipped construction.
On the headline holdout metrics the direct model wins, and not narrowly:

| Construction | Worst ρ | Worst median \|log err\| |
|---|---|---|
| Two-stage (shipped value × shipped record) | 0.2266 | 14.5227 |
| Direct EV (gated pair, averaged) | **0.3996** | **3.4492** |

The ship rule had a second leg, stated in the code before the numbers
were read: the direct model must also order the **launched** peers at
least as well, because the headline metrics are dominated by the
record's zeros — a model that predicts ~0 for every pre-token row wins
them by construction — while this board ranks nothing but pre-token
rows. Among the 53 launched peers in the pooled holdouts:

| Construction | ρ (launched only) | Median \|log err\| (launched only) |
|---|---|---|
| Two-stage | **0.4038** | **1.4575** |
| Direct EV | 0.0677 | 10.7398 |

The direct model's win was the zeros; on the peers that actually
launched — the only ranking evidence that transfers to a board of
future launches — it is not close. **The two-stage construction ships**,
and the test is printed here and on the dashboard in full, headline
numbers included.

## The verdict — money, not thresholds — and its stability

At the standard scenario — a $10,000 deposit, 7% of the launch value
going to depositors, a 12-week horizon, T-bills at 4% — each row's
verdict is computed, not labelled:

> expected drop = record × 7% × launch value × deposit ÷ TVL
> net = expected drop − (plan setup + weekly cost × 12) − deposit × 4% × 12/52

**Farm** at net ≥ $25, **Thin** above $0, else **Skip**: the board lands
at **19 Farm, 18 Thin, 163 Skip** (v8: 21/22/157 — the winsorized pair
repriced launch values, and verdicts followed). The top of the board is
Skip-heavy and the README says why: the largest launch values sit on the
largest TVLs, where a $10,000 deposit earns a thin share of any drop.
The detail view shows each row's waterfall and its break-even record
("would need a 418% record — no record reaches it" is a real line, on
the #1 row). The dashboard's scenario controls (deposit $1K–$25K, drop
share 3.5–14%, horizon 6–26 weeks) recompute every verdict live; the
page's arithmetic is the program's, checked to the cent in QA. The
**farm queue** view lists the Farm and Thin rows as one work list
ordered by net per active hour, with the whole queue's totals at the
scenario in force: at the standard scenario, **$1,485 expected net over
50.0 active hours, $835 of plan costs** for the Farm rows.

**v10 adds the stability read.** A verdict at one scenario invites the
question of how much of it is the protocol and how much the scenario.
So every row's verdict is also computed over a 27-scenario grid —
deposit $2,500 / $10,000 / $40,000 × required return (the T-bill leg)
4% / 7% / 10% × horizon 6 / 12 / 24 weeks, drop share held at 7% — and
the counts ride on the row (`grid_farm` / `grid_thin` / `grid_skip`)
and print in its receipt. Over the board's 200 rows: **3 are Farm in a
majority of the grid, none is Farm in all 27, and 50 are Skip in all
27.** The honest summary of the standard scenario's 19 Farm rows is
that most of them are Farm only near the scenario that produced them;
the grid says which three are not.

## The accounting and the seal

Every one of the 758 protocols lands in exactly one group, and the
counts sum to 758 on the page: ranked — watchlist 40, off-list above the
floor 19, early below the floor 141; token trades — priced peers 121,
recorded without a usable cap 295; set aside — bridges 44, staking forms
43, exchange custody 42, versioned or wrapped releases 13. The 142
set-aside protocols are listed by name in the dashboard's set-aside
view, each group with the rule that set it aside. Above the bar, the
page recomputes its own table's checksum (FNV-1a over the board rows,
exactly as `buildRadar()` seals it — this run: **b866d7f4**, unchanged
from v9, because the shipped construction is unchanged) and prints
whether it matches. Board total: **$572,291,580** of downside-adjusted
implied value over 200 rows (the plain product totals more; the factor
averages ≈0.47 — the adjustment is the ranking, not a discount applied
for show).

## The development log

The dashboard carries a development log — v3 → v15, one line per
version, the decisive change and the judged result where one exists:
v3's hand-set board at 87.64% / #10,532; v5 and v6 built and measured
but never submitted (no rate exists, and none is printed); v7 at
94.80% / #363; v8 at 92.14% / #3,561; v9 with its dev heat, 90.53%,
and no place (its leaderboard settling was not yet known); v10 with
its dev heat, 91.97%, and no place (the same); v11 with its dev heat,
91.97%, and no place (the same); v12–v14 built and measured, never
submitted or heated, folded into this entry; v15 marked
*this entry*. The log's point is the series' own discipline
made visible: every version exists because the previous version's
numbers said what to try next, and every number in it is checkable
against the platform's records or the fit reports of the version it
names.

## The board and the farm plans

200 launch candidates ranked by downside-adjusted implied value, the
snapshot's 40-protocol watchlist fully covered and badged. Each row prints
its rank and rank span, TVL, record, launch value, implied value, EV
range, verdict with net and net-per-hour, and a plan summary (kind ·
steps · active hours · total cost). The dashboard sorts on the numeric
columns and filters by search text, chain, watchlist and verdict; the
views are the launch board, a **category deep-dive** (each category's
priced-peer count, fitted multiple, realized median multiple, board
weight and top name), the **farm queue**, the already-trading record,
and the set-aside list; the board exports to CSV and JSON. Each row
opens a detail view with the price receipt (TVL → fitted multiple →
launch value → × record → plain product → × downside factor → implied
value; for the shipped average, the mean of the two designs' receipts;
the record line names the shipped construction), the calibrated range
drawn to scale, the verdict waterfall with its break-even, the
**verdict-stability counts** over the 27-scenario grid, the
category's nearest priced peers by TVL distance, a
**peer-distribution strip** — one tick per priced peer in the category
on a log scale, the peer median marked, this row's fitted multiple as a
diamond — and the farm plan. The edition is a broadsheet: paper ground,
serif nameplate, ruled stat row, square corners — the same functions in
a different grammar, with four screenshots (board, detail, farm queue,
categories).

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

- The winsorized pair's ship is narrow and two-sided: worst-holdout
  error improves 1.2648 → 1.2599 while the pooled holdout error worsens
  (1.0839 → 1.1619) and the leave-one-out miss worsens (×3.33 → ×3.41).
  The pre-stated gate is the worst-holdout pair; a reader who weights
  the pooled leg more would keep v8's pair. Both reads are printed.
- The value model's worst-holdout median error still sits above v5's
  single-design figure (1.2599 vs 1.2408); the shipped averages buy
  ranking and (until v9) pooled accuracy with it. The benchmark table
  above is the whole story.
- On the leave-one-out and walk-forward ladders the flat multiple ranks
  marginally better (ρ) while missing wider; the value model's edge is
  the typical miss, ×3.3–3.4 against ×4.7–5.2. That is a real but modest
  edge, and the ladders print both halves of it.
- The ranking adjustment's holdout margins (+0.52% / +0.18% of top-20
  capture) are inside the noise of a 24-peer holdout; the gate required
  only that both be positive, and both are — by little. A different
  split could flip either.
- The calibration's holdout gains are measured on 24-peer-class holdout
  shares of a 758-protocol universe (the record's holdouts are larger —
  roughly 150 protocols each — but the offsets rest on per-category
  training counts as low as 10). The final model's offsets are refit on
  the full universe, as the final logistic is; the printed AUC/Brier
  gains are the honest out-of-sample read, and they are large enough
  (+0.057/+0.015 AUC) to clear the bar with room — but a different split
  could shrink them.
- The category × age-band near-miss is a margin call, not a rout: its
  worst-holdout Brier gain beat the shipped offsets' by 0.0004 against a
  0.001 displacement bar. On another split it could displace; the
  simpler construction ships until it does so clearly.
- The direct-EV rejection rests on 53 launched peers in the pooled
  holdouts. That subset is small; it is also the only subset whose
  ranking speaks to this board, and the gap there (ρ 0.40 vs 0.07) is
  far outside its noise.
- The stack's rejection is the mirror image of the direct-EV one: there
  the headline metrics flattered the challenger and the launched subset
  condemned it; here the error leg flatters the stack (×4.66 vs ×6.34)
  and the ranking legs condemn it (ρ 0.36 vs 0.59; capture lower on
  both holdouts). A reader who prices rather than ranks could
  reasonably want the stack's estimates; this board's job is the
  ranking, and the gate was written for the ranking.
- Judged heats do not track the scorecard: v8 shipped the series'
  largest measured model gain (the calibration, +0.057 AUC) and
  settled **below** v7 (92.14% / #3,561 against 94.80% / #363), while
  v7 had climbed from a 91.44% dev read to 94.80% with no artifact
  change at all. Artifact deltas of the size any recent version can
  still produce are worth, on this evidence, at most ~1 point of win
  rate and plausibly ~0; the rest is the draw of the matches.
- 24 peers per value holdout is a small sample; ρ differences under
  ~0.01 are within noise, which is why the gate, the noise band, the
  selection rule and the cross-tournament rule were all stated before
  the fits ran.
- The ranges are wide because pre-token pricing is wide: a P25–P75 that
  spans roughly ×0.34 to ×2.96 of the launch value. A narrower printed
  range would be a claim the data does not support.
- At the standard scenario most rows verdict Skip. That is the
  deposit-share arithmetic, not a defect the tiers were tuned to hide —
  the scenario controls exist so the reader can reprice it, and the
  stability grid exists so the reader can see how scenario-bound the
  exceptions are.
- Everything is fitted on the sealed snapshot as of 2026-11-14; nothing
  here knows anything after that date.
