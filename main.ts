// Token Radar v9 — the next heat after v8: v8's judged result is
// this build's input, and every change below had to beat v8's shipped
// construction on the same splits before it was allowed to ship.
//
// v7 settled at 94.80% on the live board (rank #363 of 24,573,
// interval [93.31%, 96.30%]) against a paid-zone cutoff at 96.36%, and
// v8's dev heat read 92.14% against v7's 91.44%. v8's own ceiling
// check located the remaining gap mostly in the judged-match sample,
// with the value stage at its information limit and the record's
// smooth part spent. v9 spends its effort where that evidence said
// room might remain — every test on the same splits, under the same
// pre-stated gates, every result printed:
//
//   1. The record, round two. (a) Category × age-band offsets: the
//      shipped per-category offsets refined per age band inside each
//      category, shrunk toward the category offset, fitted on the
//      training split alone and held to the calibration gate
//      (≥ +0.003 AUC on both holdouts, Brier no worse on either).
//      (b) Recency weighting: the shipped logistic refit with train
//      peers weighted by snapshot-relative age at three half-lives —
//      the walk-forward family has always scored worse than the
//      random folds, which says the record drifts in time; the
//      weighted fit faces the same gate against the calibrated
//      shipped record. (c) A small deterministic stump ensemble —
//      fixed rounds, fixed threshold grid, no seed to draw — over
//      [growth, age, size, category rate, chains], which must beat
//      the shipped construction on both holdouts AND on walk-forward
//      Brier before it may replace it.
//   2. The value stage's last untried angles. (a) Design M — the L1
//      (median) regression that has sat in every tournament since v5
//      without shipping — tested as an added ensemble member beside
//      the shipped configuration. (b) The shipped pair (Huber C,
//      ridge E) refit on a target winsorized at the train split's own
//      5th/95th percentiles, a different claim from treatments
//      T1/T2's fixed window clips. Either ships only under the
//      series' no-regression rule: no worse on either worst-holdout
//      metric, strictly better on at least one. If both fail, the
//      value stage is declared closed on the page, with the v5–v9
//      tournament history as the evidence.
//   3. The ranking rule: the board ranks on expected value; v9 tests
//      ranking on the downside-adjusted product — each row's EV
//      scaled by its own category's P25/P50 residual factor — scored
//      by the realized value the top 20 captures on each holdout. It
//      ships only if it captures more on BOTH holdouts.
//   4. A new face: v5–v8 shared one dark terminal design; v9 is set
//      as an editorial broadsheet — paper, ink, a serif nameplate,
//      ruled columns — and adds the fourth screenshot the rules
//      allow (the categories edition). Everything v7 and v8 proved —
//      the seal, the 758 accounting, the category deep-dive, the farm
//      queue, the peer strip, the calibrated ranges, the money
//      verdict with live scenario controls — is kept.
//
// The fit stays deterministic: fixed splits, fixed iteration counts, a
// hash-seeded bootstrap — no clock, no unseeded randomness. Two runs
// write the same bytes. No protocol is named or scored by hand.
//
// Node 22, standard library only. Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

/* ================= snapshot ================= */

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot is missing protocols or watchlist');
  }
  return raw;
}

const DAY_MS = 86_400_000;

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
}

/* ================= deterministic numerics ================= */

function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function solveLinear(A0: number[][], b0: number[]): number[] {
  const m = b0.length;
  const A = A0.map((r) => [...r]);
  const b = [...b0];
  for (let a = 0; a < m; a++) A[a]![a]! += 1e-9;
  for (let col = 0, row = 0; col < m && row < m; col++, row++) {
    let piv = row;
    for (let r = row + 1; r < m; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[piv]![col]!)) piv = r;
    [A[row], A[piv]] = [A[piv]!, A[row]!];
    [b[row], b[piv]] = [b[piv]!, b[row]!];
    const d = A[row]![col]!;
    for (let c = col; c < m; c++) A[row]![c]! /= d;
    b[row]! /= d;
    for (let r = 0; r < m; r++) {
      if (r === row) continue;
      const f = A[r]![col]!;
      if (f === 0) continue;
      for (let c = col; c < m; c++) A[r]![c]! -= f * A[row]![c]!;
      b[r]! -= f * b[row]!;
    }
  }
  return b;
}

/** Ordinary least squares by the normal equations, optional row weights. */
function ols(X: number[][], y: number[], weights?: number[]): number[] {
  const n = X.length;
  const m = X[0]!.length;
  const A = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const b = new Array<number>(m).fill(0);
  for (let i = 0; i < n; i++) {
    const w = weights ? weights[i]! : 1;
    for (let a = 0; a < m; a++) {
      b[a]! += w * X[i]![a]! * y[i]!;
      for (let c = 0; c < m; c++) A[a]![c]! += w * X[i]![a]! * X[i]![c]!;
    }
  }
  return solveLinear(A, b);
}

/** Ridge by the normal equations; every column penalized (features are
 * standardized first, and the target is centered, so no intercept term). */
function ridge(X: number[][], y: number[], lambda: number, weights?: number[]): number[] {
  const n = X.length;
  const m = X[0]!.length;
  const A = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const b = new Array<number>(m).fill(0);
  for (let i = 0; i < n; i++) {
    const w = weights ? weights[i]! : 1;
    for (let a = 0; a < m; a++) {
      b[a]! += w * X[i]![a]! * y[i]!;
      for (let c = 0; c < m; c++) A[a]![c]! += w * X[i]![a]! * X[i]![c]!;
    }
  }
  for (let a = 0; a < m; a++) A[a]![a]! += lambda;
  return solveLinear(A, b);
}

function ranksOf(v: number[]): number[] {
  const idx = v.map((x, i) => [x, i] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(v.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k]![1]] = avg;
    i = j + 1;
  }
  return out;
}

function spearman(a: number[], b: number[]): number {
  const ra = ranksOf(a);
  const rb = ranksOf(b);
  const n = a.length;
  const ma = ra.reduce((s, x) => s + x, 0) / n;
  const mb = rb.reduce((s, x) => s + x, 0) / n;
  let cov = 0, va = 0, vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (ra[i]! - ma) * (rb[i]! - mb);
    va += (ra[i]! - ma) ** 2;
    vb += (rb[i]! - mb) ** 2;
  }
  return cov / Math.sqrt(va * vb);
}

function auc(scores: number[], labels: number[]): number {
  const pos = scores.filter((_, i) => labels[i] === 1);
  const neg = scores.filter((_, i) => labels[i] === 0);
  let wins = 0, ties = 0;
  for (const a of pos) for (const b of neg) {
    if (a > b) wins++;
    else if (a === b) ties++;
  }
  return (wins + 0.5 * ties) / (pos.length * neg.length);
}

function brier(scores: number[], labels: number[]): number {
  return scores.reduce((s, x, i) => s + (x - labels[i]!) ** 2, 0) / scores.length;
}

/** A tiny deterministic PRNG for the bagged design's bootstrap. */
function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(1103515245, x) + 12345) & 0x7fffffff;
    return x;
  };
}

/* ================= features ================= */

function ageYears(p: Protocol, asOf: string): number | null {
  if (p.listed_at === null) return null;
  const d = (Date.parse(asOf) - Date.parse(p.listed_at)) / DAY_MS;
  if (!Number.isFinite(d) || d < 0) return null;
  return Math.min(d / 365.25, 8);
}

function ageDays(p: Protocol, asOf: string): number | null {
  if (p.listed_at === null) return null;
  const days = Math.floor((Date.parse(asOf) - Date.parse(p.listed_at)) / DAY_MS);
  return Number.isFinite(days) && days >= 0 ? days : null;
}

/** Seven-day TVL growth in units of 100%, clipped to [-60%, +120%]. */
function growthUnit(p: Protocol): number {
  return (p.change_7d === null ? 0 : clamp(p.change_7d, -60, 120)) / 100;
}

function catKey(p: Protocol): string {
  return p.category ?? 'Uncategorized';
}

/* The placebo control's values, filled by runFit before the placebo
 * fits run: for each peer, another peer's 7-day growth, assigned by a
 * fixed hash of the slug. Empty outside the placebo test, where the
 * control feature reads 0 and no shipped design carries the term. */
let controlOf: ReadonlyMap<string, number> = new Map();

interface VFeatures {
  size: number;
  growth: number;
  age: number;
  noage: number;
  chains: number;
  control: number;
  sg: number;
}

function vFeatures(p: Protocol, asOf: string, meanLnTvl: number): VFeatures {
  const age = ageYears(p, asOf);
  const size = Math.log(p.tvl_usd) - meanLnTvl;
  const growth = growthUnit(p);
  return {
    size,
    growth,
    age: age === null ? 0 : age,
    noage: age === null ? 1 : 0,
    chains: Math.min(p.chains.length, 10),
    control: controlOf.get(p.slug) ?? 0,
    sg: size * growth,
  };
}

function designRow(f: VFeatures, terms: VTerm[], withIntercept: boolean): number[] {
  const row = withIntercept ? [1] : [];
  if (terms.includes('size')) row.push(f.size);
  if (terms.includes('growth')) row.push(f.growth);
  if (terms.includes('age')) row.push(f.age, f.noage);
  if (terms.includes('chains')) row.push(f.chains);
  if (terms.includes('control')) row.push(f.control);
  if (terms.includes('sizegrowth')) row.push(f.sg);
  return row;
}

function rowDot(row: number[], beta: number[]): number {
  return row.reduce((s, x, j) => s + x * beta[j]!, 0);
}

/* ================= peer treatments =================
 * The value model's ground truth is the snapshot's tokened protocols with
 * a usable market cap. v5 kept only the ones whose mcap/TVL ratio fell in
 * (0.005, 50). v6 runs the tournament under three treatments of that
 * record and lets the held-out sets choose:
 *   T0 — v5's hard window.
 *   T1 — every usable peer; the target is winsorized to the window's
 *        edges instead of the peer being dropped.
 *   T2 — a wider window (0.001, 200), winsorized the same way.
 * Training targets follow the treatment; evaluation never does — held-out
 * scores are always against the true ln(market cap).
 */

type TreatmentId = 'T0' | 'T1' | 'T2';

const TREATMENTS: { id: TreatmentId; name: string; include: (ratio: number) => boolean; clip: [number, number] | null }[] = [
  { id: 'T0', name: 'hard window (0.005, 50) — v5’s record', include: (r) => r > 0.005 && r < 50, clip: null },
  { id: 'T1', name: 'all usable peers, target winsorized to [0.005, 50]', include: () => true, clip: [Math.log(0.005), Math.log(50)] },
  { id: 'T2', name: 'window (0.001, 200), target winsorized to [0.001, 200]', include: (r) => r > 0.001 && r < 200, clip: [Math.log(0.001), Math.log(200)] },
];

function peersOf(snapshot: Snapshot, t: (typeof TREATMENTS)[number]): Protocol[] {
  return snapshot.protocols.filter((p) => {
    if (!(p.mcap_usd !== null && p.mcap_usd > 0) || !(p.tvl_usd > 0)) return false;
    return t.include(p.mcap_usd / p.tvl_usd);
  });
}

const yTrue = (p: Protocol): number => Math.log(p.mcap_usd! / p.tvl_usd);

function yTrain(p: Protocol, t: (typeof TREATMENTS)[number]): number {
  const y = yTrue(p);
  return t.clip ? clamp(y, t.clip[0], t.clip[1]) : y;
}

/* ================= the value designs =================
 * Every design predicts ln(mcap / TVL) from the same candidate terms and
 * faces the same gate (below). Kinds:
 *   AC — OLS (A) or Huber IRLS (C) on the terms + a shrunk category
 *        residual stage. (v5's A and C.)
 *   B  — a shrunk category level first, OLS on the residuals. (v5's B.)
 *   D  — direct ln(market cap) target, Huber + category stage.
 *   E  — ridge over standardized terms (lambda by train-internal CV) +
 *        category stage. Gated, it may drop terms like any design;
 *        ungated ("E-full") it retains them all, shrunk.
 *   H  — E with Huber IRLS weights inside the ridge.
 *   M  — median (L1) regression by IRLS + category stage.
 *   Bc — bagged C: 25 hash-seeded bootstrap resamples, predictions averaged.
 *   F  — C plus per-category size slopes, shrunk, for categories with at
 *        least 8 train peers; admitted by an add-one gate against C.
 *   CG — v8: C plus per-category GROWTH slopes, shrunk the same way;
 *        admitted by the same add-one gate against C.
 * 'control' is a candidate term only inside the placebo test: it is in
 * no design's gate list, and the tournament never sees it. 'sizegrowth'
 * (size × growth) is a candidate term only in the tournament's v8
 * variant — v8's interaction test.
 */

const VTERMS = ['size', 'growth', 'age', 'chains', 'category'] as const;
type VTerm = (typeof VTERMS)[number] | 'control' | 'sizegrowth';
/** Terms a fitted line's kept list may name (used to refit members). */
const FIT_TERMS: readonly string[] = [...VTERMS, 'control', 'sizegrowth'];

interface ValueModel {
  kind: 'AC' | 'B' | 'D' | 'E' | 'BAG' | 'F' | 'CG' | 'AVG';
  design: string;
  terms: VTerm[];
  beta: number[];
  catEff: Map<string, number>;
  levels: Map<string, number>;
  globalMean: number;
  keys: string[];
  means: number[];
  sds: number[];
  yMean: number;
  lambda: number | null;
  models: ValueModel[];
  slopes: Map<string, number>;
  meanLnTvl: number;
}

function blankModel(kind: ValueModel['kind'], design: string, terms: VTerm[], meanLnTvl: number): ValueModel {
  return {
    kind, design, terms: [...terms], beta: [], catEff: new Map(), levels: new Map(), globalMean: 0,
    keys: [], means: [], sds: [], yMean: 0, lambda: null, models: [], slopes: new Map(), meanLnTvl,
  };
}

function catStage(trainSet: Protocol[], y: number[], pred: number[], terms: VTerm[]): Map<string, number> {
  const catEff = new Map<string, number>();
  if (!terms.includes('category')) return catEff;
  const sums = new Map<string, { s: number; n: number }>();
  trainSet.forEach((p, i) => {
    const k = catKey(p);
    const e = sums.get(k) ?? { s: 0, n: 0 };
    e.s += y[i]! - pred[i]!;
    e.n += 1;
    sums.set(k, e);
  });
  for (const [k, e] of sums) catEff.set(k, e.s / (e.n + 8));
  return catEff;
}

function huberWeights(resid: number[]): number[] {
  const centre = median(resid);
  const mad = median(resid.map((r) => Math.abs(r - centre))) || 1;
  const delta = 1.345 * mad;
  return resid.map((r) => (Math.abs(r) <= delta ? 1 : delta / Math.abs(r)));
}

function fitAC(design: 'A' | 'C', trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const X = trainSet.map((p) => designRow(vFeatures(p, asOf, meanLnTvl), terms, true));
  const y = trainSet.map((p) => yTrain(p, t));
  let beta = ols(X, y);
  if (design === 'C') {
    for (let round = 0; round < 3; round++) {
      const resid = trainSet.map((p, i) => y[i]! - rowDot(X[i]!, beta));
      beta = ols(X, y, huberWeights(resid));
    }
  }
  const model = blankModel('AC', design, terms, meanLnTvl);
  model.beta = beta;
  model.catEff = catStage(trainSet, y, trainSet.map((p, i) => rowDot(X[i]!, beta)), terms);
  return model;
}

function fitB(trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const y = trainSet.map((p) => yTrain(p, t));
  const globalMean = y.reduce((s, x) => s + x, 0) / y.length;
  const levels = new Map<string, number>();
  if (terms.includes('category')) {
    const sums = new Map<string, { s: number; n: number }>();
    trainSet.forEach((p, i) => {
      const k = catKey(p);
      const e = sums.get(k) ?? { s: 0, n: 0 };
      e.s += y[i]!;
      e.n += 1;
      sums.set(k, e);
    });
    for (const [k, e] of sums) levels.set(k, (e.s + 6 * globalMean) / (e.n + 6));
  }
  const levelOf = (p: Protocol): number => (terms.includes('category') ? levels.get(catKey(p)) ?? globalMean : globalMean);
  const resid = trainSet.map((p, i) => y[i]! - levelOf(p));
  const X = trainSet.map((p) => designRow(vFeatures(p, asOf, meanLnTvl), terms, false));
  const model = blankModel('B', 'B', terms, meanLnTvl);
  model.beta = X[0]!.length > 0 ? ols(X, resid) : [];
  model.levels = levels;
  model.globalMean = globalMean;
  return model;
}

function fitD(trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const X = trainSet.map((p) => designRow(vFeatures(p, asOf, meanLnTvl), terms, true));
  const y = trainSet.map((p) => Math.log(p.tvl_usd) + yTrain(p, t));
  let beta = ols(X, y);
  for (let round = 0; round < 3; round++) {
    const resid = trainSet.map((p, i) => y[i]! - rowDot(X[i]!, beta));
    beta = ols(X, y, huberWeights(resid));
  }
  const model = blankModel('D', 'D', terms, meanLnTvl);
  model.beta = beta;
  model.catEff = catStage(trainSet, y, trainSet.map((p, i) => rowDot(X[i]!, beta)), terms);
  return model;
}

const EKEY_ORDER: [VTerm, string[]][] = [
  ['size', ['size']],
  ['growth', ['growth']],
  ['age', ['age', 'noage']],
  ['chains', ['chains']],
  ['control', ['control']],
  ['sizegrowth', ['sg']],
];

function eKeys(terms: VTerm[]): string[] {
  return EKEY_ORDER.filter(([term]) => terms.includes(term)).flatMap(([, ks]) => ks);
}

function standardize(trainSet: Protocol[], keys: string[], asOf: string, meanLnTvl: number): { Z: number[][]; means: number[]; sds: number[] } {
  const raw = trainSet.map((p) => {
    const f = vFeatures(p, asOf, meanLnTvl) as unknown as Record<string, number>;
    return keys.map((k) => f[k]!);
  });
  const means = keys.map((_, j) => raw.reduce((s, r) => s + r[j]!, 0) / raw.length);
  const sds = keys.map((_, j) => Math.sqrt(raw.reduce((s, r) => s + (r[j]! - means[j]!) ** 2, 0) / raw.length) || 1);
  const Z = raw.map((r) => r.map((x, j) => (x - means[j]!) / sds[j]!));
  return { Z, means, sds };
}

const LAMBDAS = [0.1, 0.3, 1, 3, 10, 30, 100];

/** lambda by 5-fold cross-validation inside the train set alone (folds by
 * a fixed hash of the slug); the held-out sets are never consulted. */
function cvLambda(trainSet: Protocol[], fitOn: (idx: number[], lambda: number) => (i: number) => number, y: number[]): number {
  let best = LAMBDAS[0]!;
  let bestErr = Number.POSITIVE_INFINITY;
  for (const lam of LAMBDAS) {
    let se = 0;
    let cnt = 0;
    for (let fold = 0; fold < 5; fold++) {
      const tr: number[] = [];
      const te: number[] = [];
      trainSet.forEach((p, i) => (fnv(p.slug + '#cv') % 5 === fold ? te : tr).push(i));
      if (!te.length || !tr.length) continue;
      const pred = fitOn(tr, lam);
      for (const i of te) {
        se += (pred(i) - y[i]!) ** 2;
        cnt++;
      }
    }
    const mse = se / cnt;
    if (mse < bestErr) {
      bestErr = mse;
      best = lam;
    }
  }
  return best;
}

function fitRidge(huber: boolean, design: string, trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const keys = eKeys(terms);
  const y = trainSet.map((p) => yTrain(p, t));
  const { Z, means, sds } = standardize(trainSet, keys, asOf, meanLnTvl);
  const yMean = y.reduce((s, x) => s + x, 0) / y.length;
  const yc = y.map((v) => v - yMean);
  const fitOn = (idx: number[], lam: number): ((i: number) => number) => {
    let beta = ridge(idx.map((i) => Z[i]!), idx.map((i) => yc[i]!), lam);
    if (huber) {
      for (let round = 0; round < 3; round++) {
        const resid = idx.map((i) => yc[i]! - rowDot(Z[i]!, beta));
        const wMap = huberWeights(resid);
        const w = idx.map((_, j) => wMap[j]!);
        beta = ridge(idx.map((i) => Z[i]!), idx.map((i) => yc[i]!), lam, w);
      }
    }
    return (i: number) => yMean + rowDot(Z[i]!, beta);
  };
  const lambda = cvLambda(trainSet, fitOn, y);
  const predAll = fitOn(trainSet.map((_, i) => i), lambda);
  // Recover beta for the receipt: refit on all rows with the chosen lambda.
  let beta = ridge(Z, yc, lambda);
  if (huber) {
    for (let round = 0; round < 3; round++) {
      const resid = trainSet.map((p, i) => yc[i]! - rowDot(Z[i]!, beta));
      beta = ridge(Z, yc, lambda, huberWeights(resid));
    }
  }
  const model = blankModel('E', design, terms, meanLnTvl);
  model.keys = keys;
  model.means = means;
  model.sds = sds;
  model.yMean = yMean;
  model.beta = beta;
  model.lambda = lambda;
  model.catEff = catStage(trainSet, y, trainSet.map((_, i) => predAll(i)), terms);
  return model;
}

function fitM(trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const X = trainSet.map((p) => designRow(vFeatures(p, asOf, meanLnTvl), terms, true));
  const y = trainSet.map((p) => yTrain(p, t));
  let beta = ols(X, y);
  for (let round = 0; round < 25; round++) {
    const resid = trainSet.map((p, i) => y[i]! - rowDot(X[i]!, beta));
    const w = resid.map((r) => 1 / Math.max(Math.abs(r), 0.05));
    const next = ols(X, y, w);
    const shift = Math.max(...next.map((v, j) => Math.abs(v - beta[j]!)));
    beta = next;
    if (shift < 1e-7) break;
  }
  const model = blankModel('AC', 'M', terms, meanLnTvl);
  model.beta = beta;
  model.catEff = catStage(trainSet, y, trainSet.map((p, i) => rowDot(X[i]!, beta)), terms);
  return model;
}

/** v9's winsorized variants of the shipped pair: fitAC and fitRidge
 * with the training target clipped at the TRAIN set's own 5th/95th
 * percentiles. The clip bounds are read from the set being fitted, so
 * a refit on any subset clips by that subset's own record — no
 * held-out figure ever sets a bound. Evaluation is always against the
 * true target; only the fit is winsorized. */
function clipBounds(trainSet: Protocol[], t: (typeof TREATMENTS)[number]): [number, number] {
  const ys = trainSet.map((p) => yTrain(p, t));
  return [quantile(ys, 0.05), quantile(ys, 0.95)];
}

function fitACClip(design: 'A' | 'C', trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const [lo, hi] = clipBounds(trainSet, t);
  const X = trainSet.map((p) => designRow(vFeatures(p, asOf, meanLnTvl), terms, true));
  const y = trainSet.map((p) => clamp(yTrain(p, t), lo, hi));
  let beta = ols(X, y);
  if (design === 'C') {
    for (let round = 0; round < 3; round++) {
      const resid = trainSet.map((p, i) => y[i]! - rowDot(X[i]!, beta));
      beta = ols(X, y, huberWeights(resid));
    }
  }
  const model = blankModel('AC', design, terms, meanLnTvl);
  model.beta = beta;
  model.catEff = catStage(trainSet, y, trainSet.map((p, i) => rowDot(X[i]!, beta)), terms);
  return model;
}

function fitRidgeClip(trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const [lo, hi] = clipBounds(trainSet, t);
  const keys = eKeys(terms);
  const y = trainSet.map((p) => clamp(yTrain(p, t), lo, hi));
  const { Z, means, sds } = standardize(trainSet, keys, asOf, meanLnTvl);
  const yMean = y.reduce((s, x) => s + x, 0) / y.length;
  const yc = y.map((v) => v - yMean);
  const fitOn = (idx: number[], lam: number): ((i: number) => number) => {
    const beta = ridge(idx.map((i) => Z[i]!), idx.map((i) => yc[i]!), lam);
    return (i: number) => yMean + rowDot(Z[i]!, beta);
  };
  const lambda = cvLambda(trainSet, fitOn, y);
  const predAll = fitOn(trainSet.map((_, i) => i), lambda);
  const model = blankModel('E', 'E', terms, meanLnTvl);
  model.keys = keys;
  model.means = means;
  model.sds = sds;
  model.yMean = yMean;
  model.beta = ridge(Z, yc, lambda);
  model.lambda = lambda;
  model.catEff = catStage(trainSet, y, trainSet.map((_, i) => predAll(i)), terms);
  return model;
}

/** v10's weighted winsorized fits: fitACClip / fitRidgeClip with a
 * per-row sample weight, built for the imputation-widened peer set.
 * Rows at weight 1 are real peers; imputed rows enter below 1. The
 * clip bounds are read from the weight-1 rows alone — an imputed
 * figure never sets a bound the real record did not. */
function fitACClipW(design: 'A' | 'C', trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number], weights: number[]): ValueModel {
  const real = trainSet.filter((_, i) => weights[i] === 1);
  const [lo, hi] = clipBounds(real.length ? real : trainSet, t);
  const X = trainSet.map((p) => designRow(vFeatures(p, asOf, meanLnTvl), terms, true));
  const y = trainSet.map((p) => clamp(yTrain(p, t), lo, hi));
  let beta = ols(X, y, weights);
  if (design === 'C') {
    for (let round = 0; round < 3; round++) {
      const resid = trainSet.map((p, i) => y[i]! - rowDot(X[i]!, beta));
      const hw = huberWeights(resid);
      beta = ols(X, y, weights.map((w, i) => w * hw[i]!));
    }
  }
  const model = blankModel('AC', design, terms, meanLnTvl);
  model.beta = beta;
  model.catEff = catStage(trainSet, y, trainSet.map((p, i) => rowDot(X[i]!, beta)), terms);
  return model;
}

function fitRidgeClipW(trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number], weights: number[]): ValueModel {
  const real = trainSet.filter((_, i) => weights[i] === 1);
  const [lo, hi] = clipBounds(real.length ? real : trainSet, t);
  const keys = eKeys(terms);
  const y = trainSet.map((p) => clamp(yTrain(p, t), lo, hi));
  const { Z, means, sds } = standardize(trainSet, keys, asOf, meanLnTvl);
  const wSum = weights.reduce((s, x) => s + x, 0);
  const yMean = y.reduce((s, v, i) => s + weights[i]! * v, 0) / wSum;
  const yc = y.map((v) => v - yMean);
  const fitOn = (idx: number[], lam: number): ((i: number) => number) => {
    const beta = ridge(idx.map((i) => Z[i]!), idx.map((i) => yc[i]!), lam, idx.map((i) => weights[i]!));
    return (i: number) => yMean + rowDot(Z[i]!, beta);
  };
  const lambda = cvLambda(trainSet, fitOn, y);
  const predAll = fitOn(trainSet.map((_, i) => i), lambda);
  const model = blankModel('E', 'E', terms, meanLnTvl);
  model.keys = keys;
  model.means = means;
  model.sds = sds;
  model.yMean = yMean;
  model.beta = ridge(Z, yc, lambda, weights);
  model.lambda = lambda;
  model.catEff = catStage(trainSet, y, trainSet.map((_, i) => predAll(i)), terms);
  return model;
}

/** v10's TVL imputation model: ln TVL on ln mcap, chain count and a
 * shrunk category offset, fitted on the complete tokened peers only.
 * It prices the TVL the snapshot does not record for a tokened
 * protocol, so the value pair can train on that protocol at a
 * discount instead of never seeing it. */
function fitTvlModel(complete: Protocol[]): { predict: (p: Protocol) => number } {
  const X = complete.map((p) => [1, Math.log(p.mcap_usd!), Math.log(1 + p.chains.length)]);
  const y = complete.map((p) => Math.log(p.tvl_usd));
  const beta = ols(X, y);
  const sums = new Map<string, { s: number; n: number }>();
  complete.forEach((p, i) => {
    const k = catKey(p);
    const e = sums.get(k) ?? { s: 0, n: 0 };
    e.s += y[i]! - rowDot(X[i]!, beta);
    e.n += 1;
    sums.set(k, e);
  });
  const catOff = new Map<string, number>();
  for (const [k, e] of sums) catOff.set(k, e.s / (e.n + 8));
  return {
    predict: (p: Protocol): number =>
      rowDot([1, Math.log(p.mcap_usd!), Math.log(1 + p.chains.length)], beta) + (catOff.get(catKey(p)) ?? 0),
  };
}

/** v10's stacked ranking: a ridge meta-learner (lambda 3, on
 * standardized features) over the two stages' own outputs — the
 * value model's log multiple, the record's logit, size and the
 * downside factor — fitted on cross-fitted predictions, never on
 * in-sample ones. Its target is the peer's realized ln market cap,
 * so its output is a log expected value directly. */
function stackFeatures(logMult: number, recordProb: number, factor: number, tvlUsd: number, meanLnTvl: number): number[] {
  const r = clamp(recordProb, 1e-4, 1 - 1e-4);
  return [logMult, Math.log(r / (1 - r)), Math.log(Math.max(tvlUsd, 1)) - meanLnTvl, Math.log(Math.max(factor, 0.01))];
}

function fitStack(X: number[][], y: number[]): StackModel {
  const m = X[0]!.length;
  const means = Array.from({ length: m }, (_, j) => X.reduce((s, r) => s + r[j]!, 0) / X.length);
  const sds = Array.from({ length: m }, (_, j) => Math.sqrt(X.reduce((s, r) => s + (r[j]! - means[j]!) ** 2, 0) / X.length) || 1);
  const Z = X.map((r) => r.map((v, j) => (v - means[j]!) / sds[j]!));
  const yMean = y.reduce((s, v) => s + v, 0) / y.length;
  const yc = y.map((v) => v - yMean);
  return { yMean, means, sds, beta: ridge(Z, yc, 3) };
}

function predictStack(model: StackModel, feats: number[]): number {
  const z = feats.map((v, j) => (v - model.means[j]!) / model.sds[j]!);
  return model.yMean + rowDot(z, model.beta);
}

function fitBc(trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const models: ValueModel[] = [];
  const n = trainSet.length;
  for (let b = 0; b < 25; b++) {
    const rnd = lcg(fnv('bag' + b));
    const sample: Protocol[] = [];
    for (let i = 0; i < n; i++) sample.push(trainSet[rnd() % n]!);
    models.push(fitAC('C', sample, terms, asOf, meanLnTvl, t));
  }
  const model = blankModel('BAG', 'Bc', terms, meanLnTvl);
  model.models = models;
  return model;
}

function fitF(trainSet: Protocol[], baseTerms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const base = fitAC('C', trainSet, baseTerms, asOf, meanLnTvl, t);
  const y = trainSet.map((p) => yTrain(p, t));
  const resid = trainSet.map((p, i) => y[i]! - predictValue(base, p, asOf));
  const byCat = new Map<string, number[]>();
  trainSet.forEach((p, i) => {
    const k = catKey(p);
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k)!.push(i);
  });
  const slopes = new Map<string, number>();
  for (const [k, idxs] of byCat) {
    if (idxs.length < 8) continue;
    let num = 0;
    let den = 0;
    for (const i of idxs) {
      const s = vFeatures(trainSet[i]!, asOf, meanLnTvl).size;
      num += s * resid[i]!;
      den += s * s;
    }
    if (den <= 0) continue;
    slopes.set(k, (num / den) * (idxs.length / (idxs.length + 6)));
  }
  const model = blankModel('F', 'F', base.terms, meanLnTvl);
  model.models = [base];
  model.slopes = slopes;
  return model;
}

/** v8's interaction design: C plus a per-category slope on 7-day growth,
 * fitted and shrunk exactly as fitF fits its size slopes. The claim is
 * different from growth's failed main effect — that growth prices
 * differently inside different categories — and it faces the same
 * add-one gate against C in the tournament. */
function fitCg(trainSet: Protocol[], baseTerms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  const base = fitAC('C', trainSet, baseTerms, asOf, meanLnTvl, t);
  const y = trainSet.map((p) => yTrain(p, t));
  const resid = trainSet.map((p, i) => y[i]! - predictValue(base, p, asOf));
  const byCat = new Map<string, number[]>();
  trainSet.forEach((p, i) => {
    const k = catKey(p);
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k)!.push(i);
  });
  const slopes = new Map<string, number>();
  for (const [k, idxs] of byCat) {
    if (idxs.length < 8) continue;
    let num = 0;
    let den = 0;
    for (const i of idxs) {
      const g = vFeatures(trainSet[i]!, asOf, meanLnTvl).growth;
      num += g * resid[i]!;
      den += g * g;
    }
    if (den <= 0) continue;
    slopes.set(k, (num / den) * (idxs.length / (idxs.length + 6)));
  }
  const model = blankModel('CG', 'Cg', base.terms, meanLnTvl);
  model.models = [base];
  model.slopes = slopes;
  return model;
}

function fitDesign(design: string, trainSet: Protocol[], terms: VTerm[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number]): ValueModel {
  switch (design) {
    case 'A': return fitAC('A', trainSet, terms, asOf, meanLnTvl, t);
    case 'C': return fitAC('C', trainSet, terms, asOf, meanLnTvl, t);
    case 'B': return fitB(trainSet, terms, asOf, meanLnTvl, t);
    case 'D': return fitD(trainSet, terms, asOf, meanLnTvl, t);
    case 'E': return fitRidge(false, 'E', trainSet, terms, asOf, meanLnTvl, t);
    case 'H': return fitRidge(true, 'H', trainSet, terms, asOf, meanLnTvl, t);
    case 'M': return fitM(trainSet, terms, asOf, meanLnTvl, t);
    case 'Bc': return fitBc(trainSet, terms, asOf, meanLnTvl, t);
    default: throw new Error(`unknown design ${design}`);
  }
}

/** The fitted log multiple as additive components, for the detail receipt. */
function valueComponents(model: ValueModel, p: Protocol, asOf: string): { label: string; log: number }[] {
  const f = vFeatures(p, asOf, model.meanLnTvl);
  if (model.kind === 'AVG') {
    const merged = new Map<string, { sum: number; n: number }>();
    for (const m of model.models) {
      for (const c of valueComponents(m, p, asOf)) {
        const e = merged.get(c.label) ?? { sum: 0, n: 0 };
        e.sum += c.log;
        e.n += 1;
        merged.set(c.label, e);
      }
    }
    const order = ['base (all peers)', 'size', '7d growth', 'tokenless age', 'chains', 'control (another row’s growth)', 'size × growth', 'category size slope', 'category growth slope', 'category effect (shrunk)'];
    return order.filter((l) => merged.has(l)).map((l) => ({ label: l, log: merged.get(l)!.sum / model.models.length }));
  }
  if (model.kind === 'BAG') {
    const merged = new Map<string, { sum: number; n: number }>();
    for (const m of model.models) {
      for (const c of valueComponents(m, p, asOf)) {
        const e = merged.get(c.label) ?? { sum: 0, n: 0 };
        e.sum += c.log;
        e.n += 1;
        merged.set(c.label, e);
      }
    }
    const order = ['base (all peers)', 'size', '7d growth', 'tokenless age', 'chains', 'size × growth', 'category effect (shrunk)'];
    return order.filter((l) => merged.has(l)).map((l) => ({ label: l, log: merged.get(l)!.sum / model.models.length }));
  }
  if (model.kind === 'F') {
    const parts = valueComponents(model.models[0]!, p, asOf);
    const slope = model.slopes.get(catKey(p)) ?? 0;
    if (slope !== 0) parts.push({ label: 'category size slope', log: slope * f.size });
    return parts;
  }
  if (model.kind === 'CG') {
    const parts = valueComponents(model.models[0]!, p, asOf);
    const slope = model.slopes.get(catKey(p)) ?? 0;
    if (slope !== 0) parts.push({ label: 'category growth slope', log: slope * f.growth });
    return parts;
  }
  if (model.kind === 'E') {
    const byKey = new Map<string, number>();
    model.keys.forEach((k, j) => byKey.set(k, model.beta[j]!));
    let base = model.yMean;
    model.keys.forEach((k, j) => {
      base -= (model.beta[j]! * model.means[j]!) / model.sds[j]!;
    });
    const parts: { label: string; log: number }[] = [{ label: 'base (all peers)', log: base }];
    const termLog = (key: string): number => ((byKey.get(key) ?? 0) * (f as unknown as Record<string, number>)[key]!) / (model.sds[model.keys.indexOf(key)] ?? 1);
    if (model.terms.includes('size')) parts.push({ label: 'size', log: termLog('size') });
    if (model.terms.includes('growth')) parts.push({ label: '7d growth', log: termLog('growth') });
    if (model.terms.includes('age')) {
      const ageLog = ((byKey.get('age') ?? 0) * f.age) / (model.sds[model.keys.indexOf('age')] ?? 1)
        + ((byKey.get('noage') ?? 0) * f.noage) / (model.sds[model.keys.indexOf('noage')] ?? 1);
      parts.push({ label: 'tokenless age', log: ageLog });
    }
    if (model.terms.includes('chains')) parts.push({ label: 'chains', log: termLog('chains') });
    if (model.terms.includes('control')) parts.push({ label: 'control (another row’s growth)', log: termLog('control') });
    if (model.terms.includes('sizegrowth')) parts.push({ label: 'size × growth', log: termLog('sg') });
    if (model.terms.includes('category')) parts.push({ label: 'category effect (shrunk)', log: model.catEff.get(catKey(p)) ?? 0 });
    return parts;
  }
  if (model.kind === 'B') {
    const level = model.terms.includes('category') ? model.levels.get(catKey(p)) ?? model.globalMean : model.globalMean;
    const parts: { label: string; log: number }[] = [{ label: model.terms.includes('category') ? 'category level (shrunk)' : 'global level', log: level }];
    let j = 0;
    if (model.terms.includes('size')) parts.push({ label: 'size', log: model.beta[j++]! * f.size });
    if (model.terms.includes('growth')) parts.push({ label: '7d growth', log: model.beta[j++]! * f.growth });
    if (model.terms.includes('age')) parts.push({ label: 'tokenless age', log: model.beta[j++]! * f.age + model.beta[j++]! * f.noage });
    if (model.terms.includes('chains')) parts.push({ label: 'chains', log: model.beta[j++]! * f.chains });
    if (model.terms.includes('control')) parts.push({ label: 'control (another row’s growth)', log: model.beta[j++]! * f.control });
    if (model.terms.includes('sizegrowth')) parts.push({ label: 'size × growth', log: model.beta[j++]! * f.sg });
    return parts;
  }
  // AC, D and M share the row structure. D's beta prices ln(market cap);
  // its log-multiple components fold the TVL term back in (see fitD).
  let j = 0;
  const parts: { label: string; log: number }[] = [];
  if (model.kind === 'D') {
    const sizeCoef = model.terms.includes('size') ? model.beta[1]! : 0;
    parts.push({ label: 'base (all peers)', log: model.beta[j++]! - model.meanLnTvl });
    if (model.terms.includes('size')) {
      parts.push({ label: 'size', log: (sizeCoef - 1) * f.size });
      j++;
    }
  } else {
    parts.push({ label: 'base (all peers)', log: model.beta[j++]! });
    if (model.terms.includes('size')) parts.push({ label: 'size', log: model.beta[j++]! * f.size });
  }
  if (model.terms.includes('growth')) parts.push({ label: '7d growth', log: model.beta[j++]! * f.growth });
  if (model.terms.includes('age')) parts.push({ label: 'tokenless age', log: model.beta[j++]! * f.age + model.beta[j++]! * f.noage });
  if (model.terms.includes('chains')) parts.push({ label: 'chains', log: model.beta[j++]! * f.chains });
  if (model.terms.includes('control')) parts.push({ label: 'control (another row’s growth)', log: model.beta[j++]! * f.control });
  if (model.terms.includes('sizegrowth')) parts.push({ label: 'size × growth', log: model.beta[j++]! * f.sg });
  if (model.terms.includes('category')) parts.push({ label: 'category effect (shrunk)', log: model.catEff.get(catKey(p)) ?? 0 });
  return parts;
}

function predictValue(model: ValueModel, p: Protocol, asOf: string): number {
  if (model.kind === 'AVG' || model.kind === 'BAG') {
    return model.models.reduce((s, m) => s + predictValue(m, p, asOf), 0) / model.models.length;
  }
  return valueComponents(model, p, asOf).reduce((s, c) => s + c.log, 0);
}

interface EvalScore {
  spearman: number;
  medAbsLogErr: number;
  n: number;
}

function evalValue(model: ValueModel, set: Protocol[], asOf: string): EvalScore {
  const predMcap = set.map((p) => Math.log(p.tvl_usd) + predictValue(model, p, asOf));
  const trueMcap = set.map((p) => Math.log(p.mcap_usd!));
  const absErr = set.map((p, i) => Math.abs(predMcap[i]! - trueMcap[i]!));
  return { spearman: spearman(predMcap, trueMcap), medAbsLogErr: median(absErr), n: set.length };
}

/* The v3 hand model, kept as the benchmark every fitted design must beat.
 * Its category medians are read from the train split only (and follow the
 * treatment's target handling), so the comparison is fair. */
function evalV3(trainSet: Protocol[], set: Protocol[], asOf: string, t: (typeof TREATMENTS)[number]): EvalScore {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of trainSet) {
    const r = Math.exp(yTrain(p, t));
    all.push(r);
    const k = catKey(p);
    if (!ratios.has(k)) ratios.set(k, []);
    ratios.get(k)!.push(r);
  }
  const global = clamp(median(all), 0.05, 3);
  const perCat = new Map<string, number>();
  for (const [k, list] of ratios) perCat.set(k, list.length >= 3 ? clamp(median(list), 0.05, 3) : global);
  const predMcap = set.map((p) => {
    const mult = perCat.get(catKey(p)) ?? global;
    const gf = 1 + (p.change_7d === null ? 0 : clamp(p.change_7d, -60, 120)) / 250;
    const age = ageYears(p, asOf);
    const af = age === null ? 1 : 1 + 0.25 * (Math.min(age, 4) / 4);
    return Math.log(p.tvl_usd * mult * gf * af);
  });
  const trueMcap = set.map((p) => Math.log(p.mcap_usd!));
  const absErr = set.map((p, i) => Math.abs(predMcap[i]! - trueMcap[i]!));
  return { spearman: spearman(predMcap, trueMcap), medAbsLogErr: median(absErr), n: set.length };
}

/* ================= splits, the gate, the tournament ================= */

function splitBy<T extends { slug: string }>(set: T[]): { train: T[]; holdA: T[]; holdB: T[] } {
  const train: T[] = [], holdA: T[] = [], holdB: T[] = [];
  for (const p of set) {
    const k = fnv(p.slug) % 5;
    if (k <= 2) train.push(p);
    else if (k === 3) holdA.push(p);
    else holdB.push(p);
  }
  return { train, holdA, holdB };
}

export interface TermVerdict {
  term: string;
  kept: boolean;
  dropA: number;
  dropB: number;
  dropAErr: number;
  dropBErr: number;
}

const GATE_RHO = 0.005;
const GATE_ERR = 0.02;

interface GatedDesign {
  kept: VTerm[];
  terms: TermVerdict[];
  holdA: EvalScore;
  holdB: EvalScore;
  pooled: EvalScore;
  model: ValueModel;
}

/** The drop-one gate, over a caller-supplied candidate list. v7's list is
 * VTERMS; the v8 variant adds 'sizegrowth' — the interaction test. */
function gateDesign(design: string, trainSet: Protocol[], holdA: Protocol[], holdB: Protocol[], asOf: string, meanLnTvl: number, t: (typeof TREATMENTS)[number], cand: readonly VTerm[]): GatedDesign {
  const full = fitDesign(design, trainSet, [...cand], asOf, meanLnTvl, t);
  const fullA = evalValue(full, holdA, asOf);
  const fullB = evalValue(full, holdB, asOf);
  const terms: TermVerdict[] = [];
  const kept: VTerm[] = [];
  for (const term of cand) {
    const rest = cand.filter((x) => x !== term);
    const m = fitDesign(design, trainSet, rest, asOf, meanLnTvl, t);
    const eA = evalValue(m, holdA, asOf);
    const eB = evalValue(m, holdB, asOf);
    const dropA = fullA.spearman - eA.spearman;
    const dropB = fullB.spearman - eB.spearman;
    const dropAErr = eA.medAbsLogErr - fullA.medAbsLogErr;
    const dropBErr = eB.medAbsLogErr - fullB.medAbsLogErr;
    const isKept = (dropA >= GATE_RHO || dropAErr >= GATE_ERR) && (dropB >= GATE_RHO || dropBErr >= GATE_ERR);
    if (isKept) kept.push(term);
    terms.push({ term, kept: isKept, dropA, dropB, dropAErr, dropBErr });
  }
  const model = fitDesign(design, trainSet, kept, asOf, meanLnTvl, t);
  return {
    kept,
    terms,
    holdA: evalValue(model, holdA, asOf),
    holdB: evalValue(model, holdB, asOf),
    pooled: evalValue(model, [...holdA, ...holdB], asOf),
    model,
  };
}

const worstRho = (d: { holdA: EvalScore; holdB: EvalScore }): number => Math.min(d.holdA.spearman, d.holdB.spearman);
const worstErr = (d: { holdA: EvalScore; holdB: EvalScore }): number => Math.max(d.holdA.medAbsLogErr, d.holdB.medAbsLogErr);

interface DesignLine {
  design: string;
  kept: string[];
  terms: TermVerdict[];
  holdA: EvalScore;
  holdB: EvalScore;
  pooled: EvalScore;
  lambda: number | null;
}

interface TreatmentLine {
  id: string;
  name: string;
  peers: number;
  split: { train: number; holdA: number; holdB: number };
  v3HoldA: EvalScore;
  v3HoldB: EvalScore;
  bestDesign: string;
  bestWorstRho: number;
  bestWorstErr: number;
}

const GATED_DESIGNS = ['A', 'B', 'C', 'D', 'E', 'H', 'M', 'Bc'] as const;

interface Tournament {
  treatment: (typeof TREATMENTS)[number];
  treatments: TreatmentLine[];
  peers: Protocol[];
  split: { train: Protocol[]; holdA: Protocol[]; holdB: Protocol[] };
  meanLnTvl: number;
  designs: DesignLine[];
  chosenDesign: string;
  chosenKind: 'single' | 'average';
  chosenMembers: string[];
  keptTerms: string[];
  shipTrain: ValueModel;
  v3HoldA: EvalScore;
  v3HoldB: EvalScore;
}

/** The v6/v7 tournament, parameterized by its candidate-term list and by
 * whether the Cg design (category × growth slopes) competes. Run with
 * v7's exact inputs it is v7's tournament, digit for digit; run with the
 * v8 inputs it is the interaction test. Selection rules are unchanged:
 * best single by worst held-out rho; G ships only if it beats every
 * single on both sets and both metrics; else G2 if it matches-or-beats
 * the pick's worst rho with a smaller worst error; else a within-noise
 * all-term ridge ships in a single's place. */
function runTournament(snapshot: Snapshot, cand: readonly VTerm[], withCg: boolean): Tournament {
  const asOf = snapshot.as_of;
  const treatmentLines: TreatmentLine[] = [];
  let chosen: (Tournament & { pickWorstRho: number }) | null = null;

  for (const t of TREATMENTS) {
    const peers = peersOf(snapshot, t);
    const meanLnTvl = peers.reduce((s, p) => s + Math.log(p.tvl_usd), 0) / peers.length;
    const vs = splitBy(peers);
    const pooledSet = [...vs.holdA, ...vs.holdB];

    const gated = new Map<string, GatedDesign>();
    for (const d of GATED_DESIGNS) gated.set(d, gateDesign(d, vs.train, vs.holdA, vs.holdB, asOf, meanLnTvl, t, cand));

    // F: per-category size slopes, admitted by an add-one gate against C.
    const cGated = gated.get('C')!;
    const fModel = fitF(vs.train, cGated.kept, asOf, meanLnTvl, t);
    const fA = evalValue(fModel, vs.holdA, asOf);
    const fB = evalValue(fModel, vs.holdB, asOf);
    const fKept = (fA.spearman - cGated.holdA.spearman >= GATE_RHO || cGated.holdA.medAbsLogErr - fA.medAbsLogErr >= GATE_ERR)
      && (fB.spearman - cGated.holdB.spearman >= GATE_RHO || cGated.holdB.medAbsLogErr - fB.medAbsLogErr >= GATE_ERR);
    const fLine: GatedDesign = {
      kept: fKept ? [...cGated.kept, 'catslope'] : [...cGated.kept],
      terms: cGated.terms,
      holdA: fA,
      holdB: fB,
      pooled: evalValue(fModel, pooledSet, asOf),
      model: fModel,
    };

    // Cg (v8 variant only): per-category growth slopes, same gate.
    let cgLine: GatedDesign | null = null;
    let cgKept = false;
    if (withCg) {
      const cgModel = fitCg(vs.train, cGated.kept, asOf, meanLnTvl, t);
      const cgA = evalValue(cgModel, vs.holdA, asOf);
      const cgB = evalValue(cgModel, vs.holdB, asOf);
      cgKept = (cgA.spearman - cGated.holdA.spearman >= GATE_RHO || cGated.holdA.medAbsLogErr - cgA.medAbsLogErr >= GATE_ERR)
        && (cgB.spearman - cGated.holdB.spearman >= GATE_RHO || cGated.holdB.medAbsLogErr - cgB.medAbsLogErr >= GATE_ERR);
      cgLine = {
        kept: cgKept ? [...cGated.kept, 'catgrowth'] : [...cGated.kept],
        terms: cGated.terms,
        holdA: cgA,
        holdB: cgB,
        pooled: evalValue(cgModel, pooledSet, asOf),
        model: cgModel,
      };
    }

    // The all-term ridge variants (growth + age retained, shrunk).
    const eFull = fitDesign('E', vs.train, [...VTERMS], asOf, meanLnTvl, t);
    const hFull = fitDesign('H', vs.train, [...VTERMS], asOf, meanLnTvl, t);
    const fullLine = (design: string, model: ValueModel): GatedDesign => ({
      kept: [...VTERMS],
      terms: [],
      holdA: evalValue(model, vs.holdA, asOf),
      holdB: evalValue(model, vs.holdB, asOf),
      pooled: evalValue(model, pooledSet, asOf),
      model,
    });
    const eFullLine = fullLine('Efull', eFull);
    const hFullLine = fullLine('Hfull', hFull);

    // Averages: G over every kept design (+ E-full, + F if admitted,
    // + Cg if admitted), G2 over the two best singles by worst rho.
    const memberPool: { design: string; g: GatedDesign }[] = [
      ...GATED_DESIGNS.map((d) => ({ design: d, g: gated.get(d)! })),
      { design: 'Efull', g: eFullLine },
    ];
    if (fKept) memberPool.push({ design: 'F', g: fLine });
    if (cgLine !== null && cgKept) memberPool.push({ design: 'Cg', g: cgLine });
    const avgModel = (members: { design: string; g: GatedDesign }[]): ValueModel => {
      const m = blankModel('AVG', 'G', [], meanLnTvl);
      m.models = members.map((x) => x.g.model);
      return m;
    };
    const gModel = avgModel(memberPool);
    const gLine: GatedDesign = {
      kept: memberPool.map((x) => x.design),
      terms: [],
      holdA: evalValue(gModel, vs.holdA, asOf),
      holdB: evalValue(gModel, vs.holdB, asOf),
      pooled: evalValue(gModel, pooledSet, asOf),
      model: gModel,
    };
    const singles: { design: string; g: GatedDesign }[] = [
      ...GATED_DESIGNS.map((d) => ({ design: d, g: gated.get(d)! })),
      { design: 'F', g: fLine },
    ];
    if (cgLine !== null) singles.push({ design: 'Cg', g: cgLine });
    const top2 = [...singles].sort((a, b) => worstRho(b.g) - worstRho(a.g)).slice(0, 2);
    const g2Model = avgModel(top2);
    const g2Line: GatedDesign = {
      kept: top2.map((x) => x.design),
      terms: [],
      holdA: evalValue(g2Model, vs.holdA, asOf),
      holdB: evalValue(g2Model, vs.holdB, asOf),
      pooled: evalValue(g2Model, pooledSet, asOf),
      model: g2Model,
    };

    // Selection, by the rule stated before the tournament ran:
    //  1. best single design by worst held-out rho, tie-break worst error;
    //  2. G ships instead only if it beats EVERY single design on both
    //     held-out sets (rho and median error alike);
    //  3. else G2 ships instead if it matches-or-beats the pick's worst
    //     rho with a smaller worst error, or beats its worst rho;
    //  4. else, if an all-term ridge variant sits within noise of the
    //     ship (rho within 0.01 and median error within 0.05 on both
    //     held-out sets), it ships instead — the criteria name growth and
    //     age, and a shrunk retention inside the noise costs nothing.
    let pick = singles[0]!;
    for (const s of singles) {
      if (worstRho(s.g) > worstRho(pick.g) || (worstRho(s.g) === worstRho(pick.g) && worstErr(s.g) < worstErr(pick.g))) pick = s;
    }
    let shipDesign = pick.design;
    let shipKind: 'single' | 'average' = 'single';
    let shipMembers: string[] = [pick.design];
    let shipLine: GatedDesign = pick.g;
    const gBeatsAll = singles.every((s) => gLine.holdA.spearman >= s.g.holdA.spearman && gLine.holdB.spearman >= s.g.holdB.spearman
      && gLine.holdA.medAbsLogErr <= s.g.holdA.medAbsLogErr && gLine.holdB.medAbsLogErr <= s.g.holdB.medAbsLogErr);
    if (gBeatsAll) {
      shipDesign = 'G';
      shipKind = 'average';
      shipMembers = gLine.kept;
      shipLine = gLine;
    } else if (worstRho(g2Line) > worstRho(shipLine) || (worstRho(g2Line) === worstRho(shipLine) && worstErr(g2Line) < worstErr(shipLine))) {
      shipDesign = 'G2';
      shipKind = 'average';
      shipMembers = g2Line.kept;
      shipLine = g2Line;
    }
    if (shipKind === 'single' || shipDesign === 'G2') {
      const withinNoise = (l: GatedDesign): boolean =>
        Math.abs(l.holdA.spearman - shipLine.holdA.spearman) <= 0.01 && Math.abs(l.holdB.spearman - shipLine.holdB.spearman) <= 0.01
        && Math.abs(l.holdA.medAbsLogErr - shipLine.holdA.medAbsLogErr) <= 0.05 && Math.abs(l.holdB.medAbsLogErr - shipLine.holdB.medAbsLogErr) <= 0.05;
      if (withinNoise(eFullLine)) {
        shipDesign = 'Efull';
        shipKind = 'single';
        shipMembers = ['Efull'];
        shipLine = eFullLine;
      } else if (withinNoise(hFullLine)) {
        shipDesign = 'Hfull';
        shipKind = 'single';
        shipMembers = ['Hfull'];
        shipLine = hFullLine;
      }
    }

    const v3HoldA = evalV3(vs.train, vs.holdA, asOf, t);
    const v3HoldB = evalV3(vs.train, vs.holdB, asOf, t);
    treatmentLines.push({
      id: t.id,
      name: t.name,
      peers: peers.length,
      split: { train: vs.train.length, holdA: vs.holdA.length, holdB: vs.holdB.length },
      v3HoldA,
      v3HoldB,
      bestDesign: shipDesign,
      bestWorstRho: worstRho(shipLine),
      bestWorstErr: worstErr(shipLine),
    });

    // The treatment whose winner ranks its worst held-out set best ships;
    // a tie within 0.01 goes to the treatment with more peers.
    const candWorst = worstRho(shipLine);
    if (chosen === null || candWorst > chosen.pickWorstRho + 0.01 || (Math.abs(candWorst - chosen.pickWorstRho) <= 0.01 && peers.length > chosen.peers.length)) {
      const designLines: DesignLine[] = [];
      const pushLine = (design: string, g: GatedDesign) => designLines.push({
        design, kept: [...g.kept], terms: g.terms, holdA: g.holdA, holdB: g.holdB, pooled: g.pooled, lambda: g.model.lambda,
      });
      designLines.push({
        design: 'V3', kept: ['category medians', 'growth /250', 'age up to +25%'], terms: [],
        holdA: v3HoldA, holdB: v3HoldB, pooled: evalV3(vs.train, pooledSet, asOf, t), lambda: null,
      });
      for (const d of GATED_DESIGNS) pushLine(d, gated.get(d)!);
      pushLine('F', fLine);
      if (cgLine !== null) pushLine('Cg', cgLine);
      pushLine('Efull', eFullLine);
      pushLine('Hfull', hFullLine);
      pushLine('G', gLine);
      pushLine('G2', g2Line);
      chosen = {
        treatment: t,
        treatments: treatmentLines,
        peers,
        split: vs,
        meanLnTvl,
        designs: designLines,
        chosenDesign: shipDesign,
        chosenKind: shipKind,
        chosenMembers: shipMembers,
        keptTerms: shipKind === 'single' ? [...shipLine.kept] : [...new Set(shipMembers.flatMap((m) => {
          const g = m === 'F' ? fLine : m === 'Cg' ? cgLine : m === 'Efull' ? eFullLine : m === 'Hfull' ? hFullLine : gated.get(m);
          return g ? g.kept : [];
        }))],
        shipTrain: shipLine.model,
        v3HoldA,
        v3HoldB,
        pickWorstRho: candWorst,
      };
    }
  }

  const c = chosen!;
  c.treatments = treatmentLines;
  return c;
}

/** Fit one tournament member on an arbitrary peer set, with the terms its
 * tournament line kept. Used for the shipped refit and for the
 * leave-one-out / walk-forward ladders, so all three price identically. */
function fitMemberOn(tour: Tournament, design: string, trainSet: Protocol[], snapshot: Snapshot): ValueModel {
  const asOf = snapshot.as_of;
  const t = tour.treatment;
  const asTerms = (line: DesignLine): VTerm[] => line.kept.filter((k): k is VTerm => FIT_TERMS.includes(k));
  if (design === 'F') {
    const cLine = tour.designs.find((d) => d.design === 'C')!;
    return fitF(trainSet, asTerms(cLine), asOf, tour.meanLnTvl, t);
  }
  if (design === 'Cg') {
    const cLine = tour.designs.find((d) => d.design === 'C')!;
    return fitCg(trainSet, asTerms(cLine), asOf, tour.meanLnTvl, t);
  }
  if (design === 'Efull') return fitDesign('E', trainSet, [...VTERMS], asOf, tour.meanLnTvl, t);
  if (design === 'Hfull') return fitDesign('H', trainSet, [...VTERMS], asOf, tour.meanLnTvl, t);
  const line = tour.designs.find((d) => d.design === design)!;
  return fitDesign(design, trainSet, asTerms(line), asOf, tour.meanLnTvl, t);
}

/** The shipped configuration as a predictor fitted on a given peer set. */
function shipPredictorOn(tour: Tournament, trainSet: Protocol[], snapshot: Snapshot): (p: Protocol) => number {
  const asOf = snapshot.as_of;
  if (tour.chosenKind === 'single') {
    const m = fitMemberOn(tour, tour.chosenDesign, trainSet, snapshot);
    return (p) => predictValue(m, p, asOf);
  }
  const models = tour.chosenMembers.map((d) => fitMemberOn(tour, d, trainSet, snapshot));
  return (p) => models.reduce((s, m) => s + predictValue(m, p, asOf), 0) / models.length;
}

/** Refit the shipped configuration on every peer of the chosen treatment. */
function refitShip(tour: Tournament, snapshot: Snapshot): ValueModel {
  if (tour.chosenKind === 'single') return fitMemberOn(tour, tour.chosenDesign, tour.peers, snapshot);
  const m = blankModel('AVG', tour.chosenDesign, [], tour.meanLnTvl);
  m.models = tour.chosenMembers.map((d) => fitMemberOn(tour, d, tour.peers, snapshot));
  return m;
}

/* ================= the launch-record (odds) model =================
 * A logistic fit over every protocol in the snapshot: does a protocol with
 * this record already trade a token? v6 widened the candidate set with two
 * more snapshot facts — whether the 7-day change is unreported, and
 * whether TVL sits at or above the watchlist floor — and gates both runs
 * the same way: a term is kept only if removing it drops held-out AUC by
 * >= 0.003 on both held-out sets. The shipped record is the v2 run's kept
 * model unless the v1 run's kept model beats it on both held-out sets.
 * v7 adds a third run: the same candidate set with tokenless age entering
 * as ln(1 + years) instead of raw years — the form two of the
 * leaderboard's leaders print. It ships only if its kept model beats the
 * standing kept model by >= 0.003 AUC on BOTH held-out sets; otherwise it
 * is printed as tested and rejected, with its numbers.
 * v8 adds calibration on top of the shipped run (below): the logistic's
 * probabilities may be remapped by a monotone band map or shifted by
 * per-category offsets, each fitted on the training split alone, and a
 * remap ships only if it gains >= 0.003 AUC on BOTH holdouts and worsens
 * Brier on neither.
 */

const OTERMS_V1 = ['size', 'growth', 'age', 'chains', 'catrate'] as const;
const OTERMS_V2 = ['size', 'growth', 'age', 'chains', 'catrate', 'growthmiss', 'bigtvl'] as const;
const OTERMS_V3 = ['size', 'growth', 'logage', 'chains', 'catrate', 'growthmiss', 'bigtvl'] as const;
type OTerm = (typeof OTERMS_V2)[number] | 'logage';

const hasToken = (p: Protocol): boolean => p.gecko_id !== null || p.symbol !== null;

/** A post-hoc remap of the logistic's output, fitted on a training split:
 * 'iso' is a monotone step map (pool-adjacent-violators on the train
 * predictions); 'cat' is a per-category logit offset, shrunk toward the
 * global rate, for categories with at least 10 training protocols. */
type OddsCal =
  | { kind: 'iso'; xs: number[]; ys: number[] }
  | { kind: 'cat'; off: Map<string, number> }
  | { kind: 'catage'; cat: Map<string, number>; cell: Map<string, number>; asOf: string };

interface OddsModel {
  terms: OTerm[];
  keys: string[];
  w: number[];
  means: number[];
  sds: number[];
  map: Map<string, number>;
  base: number;
  meanLnTvl: number;
  cal: OddsCal | null;
}

function catRateMap(trainSet: Protocol[]): { map: Map<string, number>; base: number } {
  const sums = new Map<string, { s: number; n: number }>();
  let tot = 0, pos = 0;
  for (const p of trainSet) {
    const k = catKey(p);
    const e = sums.get(k) ?? { s: 0, n: 0 };
    e.s += hasToken(p) ? 1 : 0;
    e.n += 1;
    sums.set(k, e);
    tot++;
    pos += hasToken(p) ? 1 : 0;
  }
  const base = pos / tot;
  const map = new Map<string, number>();
  for (const [k, e] of sums) map.set(k, (e.s + 20 * base) / (e.n + 20));
  return { map, base };
}

function oFeatures(p: Protocol, asOf: string, meanLnTvl: number, rate: number, floorUsd: number): Record<string, number> {
  const age = ageYears(p, asOf);
  return {
    size: Math.log(p.tvl_usd) - meanLnTvl,
    growth: growthUnit(p),
    age: age === null ? 0 : age,
    logage: age === null ? 0 : Math.log1p(age),
    noage: age === null ? 1 : 0,
    chains: Math.min(p.chains.length, 10),
    catrate: rate,
    growthmiss: p.change_7d === null ? 1 : 0,
    bigtvl: p.tvl_usd >= floorUsd ? 1 : 0,
  };
}

const OKEYS: Record<OTerm, string[]> = {
  size: ['size'], growth: ['growth'], age: ['age', 'noage'], logage: ['logage', 'noage'], chains: ['chains'],
  catrate: ['catrate'], growthmiss: ['growthmiss'], bigtvl: ['bigtvl'],
};

function fitOdds(trainSet: Protocol[], terms: OTerm[], asOf: string, meanLnTvl: number, floorUsd: number, weights?: number[]): OddsModel {
  const { map, base } = catRateMap(trainSet);
  const keys = terms.flatMap((term) => OKEYS[term]);
  const raw = trainSet.map((p) => {
    const f = oFeatures(p, asOf, meanLnTvl, map.get(catKey(p)) ?? base, floorUsd);
    return keys.map((k) => f[k]!);
  });
  const means = keys.map((_, j) => raw.reduce((s, r) => s + r[j]!, 0) / raw.length);
  const sds = keys.map((_, j) => {
    const v = raw.reduce((s, r) => s + (r[j]! - means[j]!) ** 2, 0) / raw.length;
    return Math.sqrt(v) || 1;
  });
  const X = raw.map((r) => [1, ...r.map((x, j) => (x - means[j]!) / sds[j]!)]);
  const yv = trainSet.map((p) => (hasToken(p) ? 1 : 0));
  /* v9's recency test passes per-row weights (an exponential decay in
   * snapshot-relative age); the gradient is then the weighted mean.
   * Unweighted fits — every fit before v9 — pass nothing. */
  const wsum = weights ? weights.reduce((s, x) => s + x, 0) : X.length;
  const w = new Array<number>(keys.length + 1).fill(0);
  for (let it = 0; it < 2000; it++) {
    const grad = new Array<number>(w.length).fill(0);
    for (let i = 0; i < X.length; i++) {
      const z = X[i]!.reduce((s, x, j) => s + x * w[j]!, 0);
      const pr = 1 / (1 + Math.exp(-clamp(z, -30, 30)));
      const wi = weights ? weights[i]! : 1;
      for (let j = 0; j < w.length; j++) grad[j]! += wi * (pr - yv[i]!) * X[i]![j]!;
    }
    for (let j = 0; j < w.length; j++) {
      const reg = j === 0 ? 0 : 0.01 * w[j]!;
      w[j]! -= 0.1 * (grad[j]! / wsum + reg);
    }
  }
  return { terms: [...terms], keys, w, means, sds, map, base, meanLnTvl, cal: null };
}

/** Exponential recency weights over a training set: a protocol listed
 * `halfLifeDays` before the snapshot counts half as much as one listed
 * today. Undated protocols take the decay at the dated median age —
 * the snapshot gives them no date to decay from, and the median is the
 * neutral reading of the set they sit in. */
function recencyWeights(trainSet: Protocol[], asOf: string, halfLifeDays: number): number[] {
  const ages = trainSet.map((p) => ageDays(p, asOf));
  const dated = ages.filter((a): a is number => a !== null).sort((a, b) => a - b);
  const medAge = dated.length ? dated[Math.floor(dated.length / 2)]! : 0;
  return ages.map((a) => Math.pow(0.5, (a ?? medAge) / halfLifeDays));
}

function oddsRaw(model: OddsModel, p: Protocol, asOf: string, floorUsd: number): number {
  const f = oFeatures(p, asOf, model.meanLnTvl, model.map.get(catKey(p)) ?? model.base, floorUsd);
  const row = [1, ...model.keys.map((k, j) => (f[k]! - model.means[j]!) / model.sds[j]!)];
  const z = row.reduce((s, x, j) => s + x * model.w[j]!, 0);
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
}

function applyCal(cal: OddsCal, raw: number, p: Protocol): number {
  if (cal.kind === 'iso') {
    for (let i = 0; i < cal.xs.length; i++) if (raw <= cal.xs[i]!) return cal.ys[i]!;
    return cal.ys[cal.ys.length - 1]!;
  }
  if (cal.kind === 'catage') {
    const off = (cal.cat.get(catKey(p)) ?? 0) + (cal.cell.get(catKey(p) + '|' + ageBandOf(p, cal.asOf)) ?? 0);
    if (off === 0) return raw;
    const z = Math.log(clamp(raw, 1e-6, 1 - 1e-6) / (1 - clamp(raw, 1e-6, 1 - 1e-6))) + off;
    return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
  }
  const off = cal.off.get(catKey(p)) ?? 0;
  if (off === 0) return raw;
  const z = Math.log(clamp(raw, 1e-6, 1 - 1e-6) / (1 - clamp(raw, 1e-6, 1 - 1e-6))) + off;
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
}

/** The record's own age bands, as the page prints them: under a year,
 * one to two, two to three, three or more, and undated. */
function ageBandOf(p: Protocol, asOf: string): number {
  const a = ageYears(p, asOf);
  if (a === null) return 4;
  return a < 1 ? 0 : a < 2 ? 1 : a < 3 ? 2 : 3;
}

function predictOdds(model: OddsModel, p: Protocol, asOf: string, floorUsd: number): number {
  const raw = oddsRaw(model, p, asOf, floorUsd);
  return model.cal === null ? raw : applyCal(model.cal, raw, p);
}

/** The isotonic band map: pool-adjacent-violators over the training
 * split's own predictions and labels. Monotone by construction, so it
 * cannot change any ranking the logistic made — a fact the calibration
 * gate reads honestly below. */
function fitIsotonic(model: OddsModel, trainSet: Protocol[], asOf: string, floorUsd: number): OddsCal {
  const pairs = trainSet
    .map((p) => ({ x: oddsRaw(model, p, asOf, floorUsd), y: hasToken(p) ? 1 : 0 }))
    .sort((a, b) => a.x - b.x);
  const blocks: { x: number; y: number; n: number }[] = [];
  for (const pr of pairs) {
    blocks.push({ x: pr.x, y: pr.y, n: 1 });
    while (blocks.length >= 2) {
      const b2 = blocks[blocks.length - 1]!;
      const b1 = blocks[blocks.length - 2]!;
      if (b1.y <= b2.y) break;
      const n = b1.n + b2.n;
      blocks.splice(blocks.length - 2, 2, { x: b2.x, y: (b1.y * b1.n + b2.y * b2.n) / n, n });
    }
  }
  return { kind: 'iso', xs: blocks.map((b) => b.x), ys: blocks.map((b) => b.y) };
}

/** Per-category logit offsets: the gap between a category's shrunk
 * realized rate and the model's mean prediction inside it, itself
 * shrunk by the category's count. Categories under 10 training
 * protocols get no offset. */
function fitCatOffsets(model: OddsModel, trainSet: Protocol[], asOf: string, floorUsd: number): OddsCal {
  const sums = new Map<string, { s: number; ps: number; n: number }>();
  for (const p of trainSet) {
    const k = catKey(p);
    const e = sums.get(k) ?? { s: 0, ps: 0, n: 0 };
    e.s += hasToken(p) ? 1 : 0;
    e.ps += oddsRaw(model, p, asOf, floorUsd);
    e.n += 1;
    sums.set(k, e);
  }
  const logit = (x: number): number => Math.log(clamp(x, 1e-4, 1 - 1e-4) / (1 - clamp(x, 1e-4, 1 - 1e-4)));
  const off = new Map<string, number>();
  for (const [k, e] of sums) {
    if (e.n < 10) continue;
    const rate = (e.s + 20 * model.base) / (e.n + 20);
    const d = (logit(rate) - logit(e.ps / e.n)) * (e.n / (e.n + 20));
    if (d !== 0) off.set(k, d);
  }
  return { kind: 'cat', off };
}

/** v9's refinement of the category offsets: a second offset per
 * category × age-band cell, fitted on the residuals the category
 * offsets leave. A cell's realized rate is shrunk toward the
 * category's own calibrated mean prediction (the category offset is
 * the prior, not the global rate), and the offset itself is shrunk by
 * the cell's count; cells under 8 training protocols get none. The
 * two offsets compose in logit space, category first, cell second. */
function fitCatAgeOffsets(model: OddsModel, trainSet: Protocol[], asOf: string, floorUsd: number): OddsCal {
  const catCal = fitCatOffsets(model, trainSet, asOf, floorUsd);
  const catOff = catCal.kind === 'cat' ? catCal.off : new Map<string, number>();
  const logit = (x: number): number => Math.log(clamp(x, 1e-4, 1 - 1e-4) / (1 - clamp(x, 1e-4, 1 - 1e-4)));
  const catPred = new Map<string, { ps: number; n: number }>();
  const cells = new Map<string, { s: number; ps: number; n: number; cat: string }>();
  for (const p of trainSet) {
    const k = catKey(p);
    const cal1: OddsCal = { kind: 'cat', off: catOff };
    const pred = applyCal(cal1, oddsRaw(model, p, asOf, floorUsd), p);
    const ce = catPred.get(k) ?? { ps: 0, n: 0 };
    ce.ps += pred;
    ce.n += 1;
    catPred.set(k, ce);
    const key = k + '|' + ageBandOf(p, asOf);
    const e = cells.get(key) ?? { s: 0, ps: 0, n: 0, cat: k };
    e.s += hasToken(p) ? 1 : 0;
    e.ps += pred;
    e.n += 1;
    cells.set(key, e);
  }
  const cell = new Map<string, number>();
  for (const [key, e] of cells) {
    if (e.n < 8) continue;
    const prior = catPred.get(e.cat)!.ps / catPred.get(e.cat)!.n;
    const rate = (e.s + 12 * prior) / (e.n + 12);
    const d = (logit(rate) - logit(e.ps / e.n)) * (e.n / (e.n + 12));
    if (d !== 0) cell.set(key, d);
  }
  return { kind: 'catage', cat: catOff, cell, asOf };
}

function evalOdds(model: OddsModel, set: Protocol[], asOf: string, floorUsd: number): { auc: number; n: number } {
  const scores = set.map((p) => predictOdds(model, p, asOf, floorUsd));
  const labels = set.map((p) => (hasToken(p) ? 1 : 0));
  return { auc: auc(scores, labels), n: set.length };
}

interface OddsRun {
  terms: TermVerdict[];
  kept: OTerm[];
  keptAucA: number;
  keptAucB: number;
  fullAucA: number;
  fullAucB: number;
  keptTrain: OddsModel;
}

function gateOdds(termList: readonly OTerm[], trainSet: Protocol[], holdA: Protocol[], holdB: Protocol[], asOf: string, meanLnTvl: number, floorUsd: number): OddsRun {
  const full = fitOdds(trainSet, [...termList], asOf, meanLnTvl, floorUsd);
  const fullA = evalOdds(full, holdA, asOf, floorUsd);
  const fullB = evalOdds(full, holdB, asOf, floorUsd);
  const terms: TermVerdict[] = [];
  const kept: OTerm[] = [];
  for (const term of termList) {
    const rest = termList.filter((x) => x !== term);
    const m = fitOdds(trainSet, [...rest], asOf, meanLnTvl, floorUsd);
    const dropA = fullA.auc - evalOdds(m, holdA, asOf, floorUsd).auc;
    const dropB = fullB.auc - evalOdds(m, holdB, asOf, floorUsd).auc;
    const isKept = dropA >= 0.003 && dropB >= 0.003;
    if (isKept) kept.push(term);
    terms.push({ term, kept: isKept, dropA, dropB, dropAErr: 0, dropBErr: 0 });
  }
  const keptTrain = fitOdds(trainSet, kept, asOf, meanLnTvl, floorUsd);
  return {
    terms,
    kept,
    keptAucA: evalOdds(keptTrain, holdA, asOf, floorUsd).auc,
    keptAucB: evalOdds(keptTrain, holdB, asOf, floorUsd).auc,
    fullAucA: fullA.auc,
    fullAucB: fullB.auc,
    keptTrain,
  };
}

/* ================= v9's stump-ensemble challenger =================
 * A small gradient-boosted ensemble of decision stumps over the
 * record's own features, hand-rolled and fully deterministic: a fixed
 * round count, a fixed learning rate, thresholds on a fixed quantile
 * grid of the training values, ties broken by feature order then
 * threshold order. No seed exists to draw. Each round fits one stump
 * to the logistic residuals by least squares (the split that most
 * reduces squared error, read off the split sums) and steps the logit
 * by the stump's leaf means, shrunk by the learning rate. */

const BOOST_FEATS = ['growth', 'age', 'noage', 'size', 'chains', 'catrate', 'bigtvl'] as const;
const BOOST_ROUNDS = 160;
const BOOST_LR = 0.08;

interface BoostStump {
  feat: string;
  thr: number;
  lv: number;
  rv: number;
}

interface BoostModel {
  f0: number;
  lr: number;
  stumps: BoostStump[];
  map: Map<string, number>;
  base: number;
  meanLnTvl: number;
  floorUsd: number;
}

function fitBoost(trainSet: Protocol[], asOf: string, meanLnTvl: number, floorUsd: number): BoostModel {
  const { map, base } = catRateMap(trainSet);
  const X = trainSet.map((p) => oFeatures(p, asOf, meanLnTvl, map.get(catKey(p)) ?? base, floorUsd));
  const y = trainSet.map((p) => (hasToken(p) ? 1 : 0));
  const grids = new Map<string, number[]>();
  for (const f of BOOST_FEATS) {
    const vals = X.map((r) => r[f]!).sort((a, b) => a - b);
    const thrs: number[] = [];
    for (let k = 1; k <= 15; k++) {
      const v = vals[Math.min(vals.length - 1, Math.floor((k * vals.length) / 16))]!;
      if (thrs.length === 0 || v > thrs[thrs.length - 1]!) thrs.push(v);
    }
    grids.set(f, thrs);
  }
  const bc = clamp(base, 1e-4, 1 - 1e-4);
  const f0 = Math.log(bc / (1 - bc));
  const F = new Array<number>(trainSet.length).fill(f0);
  const stumps: BoostStump[] = [];
  for (let round = 0; round < BOOST_ROUNDS; round++) {
    const resid = y.map((yi, i) => yi - 1 / (1 + Math.exp(-clamp(F[i]!, -12, 12))));
    let best: BoostStump | null = null;
    let bestGain = 0;
    for (const f of BOOST_FEATS) {
      for (const thr of grids.get(f)!) {
        let ls = 0, ln = 0, rs = 0, rn = 0;
        for (let i = 0; i < X.length; i++) {
          if (X[i]![f]! <= thr) { ls += resid[i]!; ln++; } else { rs += resid[i]!; rn++; }
        }
        if (ln === 0 || rn === 0) continue;
        const gain = (ls * ls) / ln + (rs * rs) / rn;
        if (gain > bestGain + 1e-12) {
          bestGain = gain;
          best = { feat: f, thr, lv: ls / ln, rv: rs / rn };
        }
      }
    }
    if (best === null) break;
    stumps.push(best);
    for (let i = 0; i < X.length; i++) F[i]! += BOOST_LR * (X[i]![best.feat]! <= best.thr ? best.lv : best.rv);
  }
  return { f0, lr: BOOST_LR, stumps, map, base, meanLnTvl, floorUsd };
}

function predictBoost(model: BoostModel, p: Protocol, asOf: string): number {
  const f = oFeatures(p, asOf, model.meanLnTvl, model.map.get(catKey(p)) ?? model.base, model.floorUsd);
  let z = model.f0;
  for (const s of model.stumps) z += model.lr * (f[s.feat]! <= s.thr ? s.lv : s.rv);
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
}

/** The shipped record, whichever construction won its gates: the gated
 * logistic (with any shipped calibration or recency weighting) or the
 * stump ensemble. buildRadar prices through this one door. */
type RecordModel =
  | { kind: 'logistic'; model: OddsModel }
  | { kind: 'boost'; model: BoostModel };

function predictRecord(rec: RecordModel, p: Protocol, asOf: string, floorUsd: number): number {
  return rec.kind === 'logistic' ? predictOdds(rec.model, p, asOf, floorUsd) : predictBoost(rec.model, p, asOf);
}

/* ================= the direct expected-value test (v8) =================
 * v7 ranks by a product of two fitted stages: a launch value and a
 * launch record. The direct alternative fits ONE model on the realized
 * product itself, over every protocol whose realized value the snapshot
 * actually records: a launched protocol's market cap, a pre-token
 * protocol's zero. (A token the snapshot names but cannot price is
 * neither — those protocols sit the test out, and the count prints.)
 * The target is ln((EV + 1) / TVL), the same log-ratio shape the value
 * stage fits, so the two gated fitters below mirror the shipped pair:
 * a Huber OLS (C's form) and a standardized ridge (E's form), each
 * drop-one gated over the same candidate terms with the same
 * thresholds, and the direct candidate is their average — the same
 * ensemble shape as the shipped G2. Splits are the same slug-hash
 * splits. The direct model ships only if its average beats the
 * two-stage product on BOTH worst-holdout metrics: Spearman ρ of the
 * EV ranking and median |log error| of EV.
 */

function realizedEV(p: Protocol): number | null {
  if (!(p.tvl_usd > 0)) return null;
  if (!hasToken(p)) return 0;
  return p.mcap_usd !== null && p.mcap_usd > 0 ? p.mcap_usd : null;
}

const zDirect = (p: Protocol): number => Math.log((realizedEV(p)! + 1) / p.tvl_usd);

function fitDirectAC(trainSet: Protocol[], terms: VTerm[], asOf: string, uniMean: number): ValueModel {
  const X = trainSet.map((p) => designRow(vFeatures(p, asOf, uniMean), terms, true));
  const y = trainSet.map(zDirect);
  let beta = ols(X, y);
  for (let round = 0; round < 3; round++) {
    const resid = trainSet.map((p, i) => y[i]! - rowDot(X[i]!, beta));
    beta = ols(X, y, huberWeights(resid));
  }
  const model = blankModel('AC', 'EV-C', terms, uniMean);
  model.beta = beta;
  model.catEff = catStage(trainSet, y, trainSet.map((p, i) => rowDot(X[i]!, beta)), terms);
  return model;
}

function fitDirectRidge(trainSet: Protocol[], terms: VTerm[], asOf: string, uniMean: number): ValueModel {
  const keys = eKeys(terms);
  const y = trainSet.map(zDirect);
  const { Z, means, sds } = standardize(trainSet, keys, asOf, uniMean);
  const yMean = y.reduce((s, x) => s + x, 0) / y.length;
  const yc = y.map((v) => v - yMean);
  const fitOn = (idx: number[], lam: number): ((i: number) => number) => {
    const beta = ridge(idx.map((i) => Z[i]!), idx.map((i) => yc[i]!), lam);
    return (i: number) => yMean + rowDot(Z[i]!, beta);
  };
  const lambda = cvLambda(trainSet, fitOn, y);
  const predAll = fitOn(trainSet.map((_, i) => i), lambda);
  const beta = ridge(Z, yc, lambda);
  const model = blankModel('E', 'EV-E', terms, uniMean);
  model.keys = keys;
  model.means = means;
  model.sds = sds;
  model.yMean = yMean;
  model.beta = beta;
  model.lambda = lambda;
  model.catEff = catStage(trainSet, y, trainSet.map((_, i) => predAll(i)), terms);
  return model;
}

function predictEV(model: ValueModel, p: Protocol, asOf: string): number {
  return Math.max(0, p.tvl_usd * Math.exp(predictValue(model, p, asOf)) - 1);
}

interface EVScore {
  rho: number;
  medErr: number;
  n: number;
}

function evalEVSet(pred: (p: Protocol) => number, set: Protocol[]): EVScore {
  const pv = set.map(pred);
  const rv = set.map((p) => realizedEV(p)!);
  return {
    rho: spearman(pv, rv),
    medErr: median(set.map((p, i) => Math.abs(Math.log(pv[i]! + 1) - Math.log(rv[i]! + 1)))),
    n: set.length,
  };
}

function gateDirect(which: 'C' | 'E', trainSet: Protocol[], holdA: Protocol[], holdB: Protocol[], asOf: string, uniMean: number): { kept: VTerm[]; model: ValueModel } {
  const fit = (ts: VTerm[]): ValueModel => (which === 'C' ? fitDirectAC(trainSet, ts, asOf, uniMean) : fitDirectRidge(trainSet, ts, asOf, uniMean));
  const cand: VTerm[] = ['size', 'growth', 'age', 'chains', 'category'];
  const full = fit(cand);
  const fA = evalEVSet((p) => predictEV(full, p, asOf), holdA);
  const fB = evalEVSet((p) => predictEV(full, p, asOf), holdB);
  const kept: VTerm[] = [];
  for (const term of cand) {
    const rest = cand.filter((x) => x !== term);
    const m = fit(rest);
    const eA = evalEVSet((p) => predictEV(m, p, asOf), holdA);
    const eB = evalEVSet((p) => predictEV(m, p, asOf), holdB);
    const isKept = (fA.rho - eA.rho >= GATE_RHO || eA.medErr - fA.medErr >= GATE_ERR)
      && (fB.rho - eB.rho >= GATE_RHO || eB.medErr - fB.medErr >= GATE_ERR);
    if (isKept) kept.push(term);
  }
  return { kept, model: fit(kept) };
}

/* ================= the fit report ================= */

export interface PlaceboLine {
  design: string;
  keptTerms: string[];
  baseRhoA: number;
  baseRhoB: number;
  baseErrA: number;
  baseErrB: number;
  withRhoA: number;
  withRhoB: number;
  withErrA: number;
  withErrB: number;
  rejected: boolean;
}

export interface FitReport {
  peers: number;
  split: { train: number; holdA: number; holdB: number };
  treatments: TreatmentLine[];
  treatment: string;
  designs: DesignLine[];
  designsBench: DesignLine[];
  chosenDesign: string;
  chosenKind: 'single' | 'average';
  chosenMembers: string[];
  keptTerms: string[];
  valueV8: { design: string; members: string[]; keptTerms: string[]; worstRho: number; worstErr: number; shipped: boolean };
  v3HoldA: EvalScore;
  v3HoldB: EvalScore;
  chosenHoldA: EvalScore;
  chosenHoldB: EvalScore;
  chosenPooled: EvalScore;
  bandFactor: number;
  bandInside: number;
  loo: { shipMiss: number; flatMiss: number; shipRho: number; flatRho: number; n: number };
  walkForward: { shipMiss: number; flatMiss: number; shipRho: number; flatRho: number; nOlder: number; nNewer: number; cutoff: string };
  placebo: PlaceboLine[];
  rangeQ: { q10: number; q25: number; q75: number; q90: number };
  rangeCover: { in2575: number; in1090: number; n: number };
  oddsUniverse: number;
  oddsTokened: number;
  oddsSplit: { train: number; holdA: number; holdB: number };
  oddsKept: string[];
  oddsTerms: TermVerdict[];
  oddsV1Kept: string[];
  oddsV1Terms: TermVerdict[];
  oddsAucA: number;
  oddsAucB: number;
  oddsFullAucA: number;
  oddsFullAucB: number;
  oddsV1AucA: number;
  oddsV1AucB: number;
  oddsV3Kept: string[];
  oddsV3Terms: TermVerdict[];
  oddsV3AucA: number;
  oddsV3AucB: number;
  oddsAgeForm: string;
  oddsBrier: { hold: number; holdBase: number; tenFold: number; tenFoldAuc: number; walkForward: number; walkForwardBase: number; wfOlder: number; wfNewer: number };
  calTest: {
    shipped: string;
    rawAucA: number; rawAucB: number; rawBrierA: number; rawBrierB: number;
    isoAucA: number; isoAucB: number; isoBrierA: number; isoBrierB: number;
    catAucA: number; catAucB: number; catBrierA: number; catBrierB: number;
    caAucA: number; caAucB: number; caBrierA: number; caBrierB: number;
  };
  valueV9: {
    mWorstRho: number; mWorstErr: number;
    ensMembers: string[]; ensWorstRho: number; ensWorstErr: number; ensShips: boolean;
    clipWorstRho: number; clipWorstErr: number; clipShips: boolean;
    shipped: string; shipMembers: string[];
    shipHoldA: EvalScore; shipHoldB: EvalScore; shipPooled: EvalScore;
  };
  recencyTest: {
    shipped: boolean; halfLifeDays: number;
    tried: { hl: number; aucA: number; aucB: number; brierA: number; brierB: number; passes: boolean }[];
  };
  boostTest: {
    aucA: number; aucB: number; brierA: number; brierB: number; wfBrier: number; rounds: number; shipped: boolean;
  };
  rankTest: {
    plainA: number; riskA: number; plainB: number; riskB: number; shipped: boolean;
  };
  wideTest: {
    complete: number; incomplete: number; capMissing: number; incTrain: number;
    tried: { w: number; worstRho: number; worstErr: number; passes: boolean }[];
    shipped: boolean; weight: number;
  };
  stackTest: {
    baseRhoA: number; baseRhoB: number; baseErrA: number; baseErrB: number;
    stackRhoA: number; stackRhoB: number; stackErrA: number; stackErrB: number;
    capBaseA: number; capStA: number; capBaseB: number; capStB: number;
    shipped: boolean;
  };
  recordName: string;
  evTest: {
    n: number; excluded: number;
    twoRhoA: number; twoRhoB: number; twoErrA: number; twoErrB: number;
    dirRhoA: number; dirRhoB: number; dirErrA: number; dirErrB: number;
    keptC: string[]; keptE: string[]; shipped: boolean;
    launchedN: number; twoRhoLaunched: number; dirRhoLaunched: number;
    twoErrLaunched: number; dirErrLaunched: number;
  };
  evMode: string;
  evRangeQ: { q25: number; q75: number };
  ageRecord: { band: string; n: number; tokened: number; share: number }[];
  ageRecordUndated: number;
}

export interface StackModel {
  yMean: number;
  means: number[];
  sds: number[];
  beta: number[];
}

interface Fitted {
  value: ValueModel;
  record: RecordModel;
  fit: FitReport;
  meanLnTvl: number;
  peerSet: Set<string>;
  evMode: 'two-stage' | 'direct';
  directModel: ValueModel | null;
  rankFactor: Map<string, number>;
  stackModel: StackModel | null;
}

function runFit(snapshot: Snapshot): Fitted {
  const asOf = snapshot.as_of;
  /* The tournament runs twice: once with v7's exact candidate set (the
   * benchmark — it must reproduce v7's shipped numbers) and once with
   * v8's interaction candidates. The v8 configuration ships only if its
   * winner does not regress on EITHER worst-holdout metric and strictly
   * improves at least one: a ρ gain bought with a worse typical error
   * is a trade, not a win, and the benchmark ships instead. */
  const tourBench = runTournament(snapshot, VTERMS, false);
  const tourV8 = runTournament(snapshot, [...VTERMS, 'sizegrowth'], true);
  const benchLine = tourBench.designs.find((d) => d.design === tourBench.chosenDesign)!;
  const v8Line = tourV8.designs.find((d) => d.design === tourV8.chosenDesign)!;
  const shipV8Value = (worstRho(v8Line) > worstRho(benchLine) && worstErr(v8Line) <= worstErr(benchLine))
    || (worstRho(v8Line) >= worstRho(benchLine) && worstErr(v8Line) < worstErr(benchLine));
  const tour = shipV8Value ? tourV8 : tourBench;
  const t = tour.treatment;

  const chosenLine = tour.designs.find((d) => d.design === tour.chosenDesign)!;

  /* v9's two value tests, against the shipped tournament's winner on
   * the same splits, under the series' no-regression rule: no worse
   * on either worst-holdout metric, strictly better on at least one.
   * (a) The L1 design M — in every tournament since v5, never shipped —
   * as an added member beside the shipped configuration. (b) The
   * shipped pair (Huber C, ridge E) refit on a target winsorized at
   * the train split's own 5th/95th percentiles. If both pass, the one
   * with the better worst-holdout ρ (then error) ships. Whatever
   * ships becomes the configuration the ladders, the ranges and the
   * board all price from. */
  const keptOf = (design: string): VTerm[] =>
    tour.designs.find((d) => d.design === design)!.kept.filter((k): k is VTerm => FIT_TERMS.includes(k));
  const mLine = tour.designs.find((d) => d.design === 'M')!;
  const noRegress = (wr: number, we: number): boolean =>
    wr >= worstRho(chosenLine) && we <= worstErr(chosenLine) && (wr > worstRho(chosenLine) || we < worstErr(chosenLine));
  const evalAvg = (models: ValueModel[]): { wr: number; we: number } => {
    const avg = blankModel('AVG', 'V9T', [], tour.meanLnTvl);
    avg.models = models;
    const eA = evalValue(avg, tour.split.holdA, asOf);
    const eB = evalValue(avg, tour.split.holdB, asOf);
    return { wr: Math.min(eA.spearman, eB.spearman), we: Math.max(eA.medAbsLogErr, eB.medAbsLogErr) };
  };
  const baseMembers = tour.chosenKind === 'average' ? [...tour.chosenMembers] : [tour.chosenDesign];
  const ensMembers = baseMembers.includes('M') ? baseMembers : [...baseMembers, 'M'];
  const ensRes = ensMembers.length === baseMembers.length
    ? { wr: worstRho(chosenLine), we: worstErr(chosenLine) }
    : evalAvg(ensMembers.map((d) => fitMemberOn(tour, d, tour.split.train, snapshot)));
  const ensShips = ensMembers.length !== baseMembers.length && noRegress(ensRes.wr, ensRes.we);
  const clipRes = evalAvg([
    fitACClip('C', tour.split.train, keptOf('C'), asOf, tour.meanLnTvl, t),
    fitRidgeClip(tour.split.train, keptOf('E'), asOf, tour.meanLnTvl, t),
  ]);
  const clipShips = noRegress(clipRes.wr, clipRes.we);
  let v9Ship: { members: string[]; clip: boolean; label: string } | null = null;
  if (ensShips && clipShips) {
    v9Ship = clipRes.wr > ensRes.wr || (clipRes.wr === ensRes.wr && clipRes.we < ensRes.we)
      ? { members: ['C', 'E'], clip: true, label: 'winsorized pair' }
      : { members: ensMembers, clip: false, label: 'ensemble + M' };
  } else if (clipShips) {
    v9Ship = { members: ['C', 'E'], clip: true, label: 'winsorized pair' };
  } else if (ensShips) {
    v9Ship = { members: ensMembers, clip: false, label: 'ensemble + M' };
  }
  const fitShipTerms = (design: string, trainSet: Protocol[], terms: VTerm[]): ValueModel =>
    v9Ship?.clip && design === 'C' ? fitACClip('C', trainSet, terms, asOf, tour.meanLnTvl, t)
      : v9Ship?.clip && design === 'E' ? fitRidgeClip(trainSet, terms, asOf, tour.meanLnTvl, t)
        : fitDesign(design, trainSet, terms, asOf, tour.meanLnTvl, t);
  const fitShipMember = (design: string, trainSet: Protocol[]): ValueModel =>
    v9Ship?.clip && (design === 'C' || design === 'E')
      ? fitShipTerms(design, trainSet, keptOf(design))
      : fitMemberOn(tour, design, trainSet, snapshot);
  const shipMembers = v9Ship ? v9Ship.members : baseMembers;
  const avgOf = (members: string[], trainSet: Protocol[]): ValueModel => {
    const m = blankModel('AVG', v9Ship ? 'V9' : tour.chosenDesign, [], tour.meanLnTvl);
    m.models = members.map((d) => fitShipMember(d, trainSet));
    return m;
  };
  let shipTrainModel: ValueModel = v9Ship ? avgOf(shipMembers, tour.split.train) : tour.shipTrain;
  let value: ValueModel = v9Ship ? avgOf(shipMembers, tour.peers) : refitShip(tour, snapshot);
  let shipPredictor = (trainSet: Protocol[]): ((p: Protocol) => number) =>
    v9Ship
      ? ((p) => predictValue(avgOf(shipMembers, trainSet), p, asOf))
      : shipPredictorOn(tour, trainSet, snapshot);

  /* v10's imputation test. Of the snapshot's 416 tokened protocols,
   * only the 128 complete ones — market cap AND TVL both recorded —
   * can enter the value record (the treatment then keeps 121); v6
   * widened the set with raw rows and every design degraded. The
   * v10 claim was different: impute the missing leg with a model
   * fitted on the complete peers and admit the imputed rows
   * DOWN-WEIGHTED (0.25, 0.5). The snapshot answers it before the
   * weights are reached: TVL is never missing — every one of the
   * 758 protocols records a TVL — so the TVL-imputation set is
   * EMPTY. The 288 unusable tokened rows are missing their CAP
   * (272 record none, 16 record zero), and a cap is the value
   * model's target: imputing it would train the fit on the
   * imputation model's own predictions, the target fabricated by
   * the test itself. So the widening machinery below runs only if
   * a priced-but-TVL-less row exists; on this snapshot it does
   * not, the complete-peer set ships, and the peer-set question is
   * closed with the reason printed, not assumed. */
  const priced = snapshot.protocols.filter((p) => hasToken(p) && p.mcap_usd !== null && p.mcap_usd > 0);
  const completePriced = priced.filter((p) => p.tvl_usd > 0);
  const incompletePriced = priced.filter((p) => !(p.tvl_usd > 0));
  const capMissing = snapshot.protocols.filter((p) => hasToken(p) && p.tvl_usd > 0 && !(p.mcap_usd !== null && p.mcap_usd > 0)).length;
  const incSplit = splitBy(incompletePriced);
  const imputeWith = (model: { predict: (p: Protocol) => number }, set: Protocol[]): Protocol[] =>
    set.map((p) => ({ ...p, tvl_usd: Math.max(1, Math.round(Math.exp(model.predict(p)))) }));
  const incTrainImp = imputeWith(fitTvlModel(splitBy(completePriced).train), incSplit.train);
  const fitWide = (baseSet: Protocol[], supplement: Protocol[], w: number): ValueModel => {
    const set = [...baseSet, ...supplement];
    const wts = set.map((_, i) => (i < baseSet.length ? 1 : w));
    const m = blankModel('AVG', 'V10W', [], tour.meanLnTvl);
    m.models = [
      fitACClipW('C', set, keptOf('C'), asOf, tour.meanLnTvl, t, wts),
      fitRidgeClipW(set, keptOf('E'), asOf, tour.meanLnTvl, t, wts),
    ];
    return m;
  };
  const wideBaseA = evalValue(shipTrainModel, tour.split.holdA, asOf);
  const wideBaseB = evalValue(shipTrainModel, tour.split.holdB, asOf);
  const wideBaseWr = Math.min(wideBaseA.spearman, wideBaseB.spearman);
  const wideBaseWe = Math.max(wideBaseA.medAbsLogErr, wideBaseB.medAbsLogErr);
  const wideTried: { w: number; worstRho: number; worstErr: number; passes: boolean }[] = [];
  let wideShip: { w: number; worstRho: number; worstErr: number } | null = null;
  for (const w of incompletePriced.length ? [0.25, 0.5] : []) {
    const mWide = fitWide(tour.split.train, incTrainImp, w);
    const eA = evalValue(mWide, tour.split.holdA, asOf);
    const eB = evalValue(mWide, tour.split.holdB, asOf);
    const wr = Math.min(eA.spearman, eB.spearman);
    const we = Math.max(eA.medAbsLogErr, eB.medAbsLogErr);
    const passes = wr >= wideBaseWr && we <= wideBaseWe && (wr > wideBaseWr || we < wideBaseWe);
    wideTried.push({ w, worstRho: wr, worstErr: we, passes });
    if (passes && (wideShip === null || wr > wideShip.worstRho || (wr === wideShip.worstRho && we < wideShip.worstErr))) {
      wideShip = { w, worstRho: wr, worstErr: we };
    }
  }
  const wideTest = {
    complete: completePriced.length, incomplete: incompletePriced.length, capMissing, incTrain: incTrainImp.length,
    tried: wideTried, shipped: wideShip !== null, weight: wideShip ? wideShip.w : 0,
  };
  let wideTrainSet: Protocol[] | null = null;
  let wideTrainWts: number[] | null = null;
  if (wideShip) {
    const wStar = wideShip.w;
    const incAllImp = imputeWith(fitTvlModel(completePriced), incompletePriced);
    wideTrainSet = [...tour.split.train, ...incTrainImp];
    wideTrainWts = wideTrainSet.map((_, i) => (i < tour.split.train.length ? 1 : wStar));
    shipTrainModel = fitWide(tour.split.train, incTrainImp, wStar);
    value = fitWide(tour.peers, incAllImp, wStar);
    shipPredictor = (baseSet: Protocol[]): ((p: Protocol) => number) => {
      /* The supplement never carries a row dated after the base
       * set's own horizon, so the walk-forward's older half is
       * supplemented only by rows its own period could have seen. */
      const horizon = baseSet.reduce((mx, p) => (p.listed_at !== null && p.listed_at > mx ? p.listed_at : mx), '');
      const supp = incTrainImp.filter((p) => p.listed_at === null || horizon === '' || p.listed_at <= horizon);
      const mWide = fitWide(baseSet, supp, wStar);
      return (p) => predictValue(mWide, p, asOf);
    };
  }
  const valueV9 = {
    mWorstRho: worstRho(mLine), mWorstErr: worstErr(mLine),
    ensMembers, ensWorstRho: ensRes.wr, ensWorstErr: ensRes.we, ensShips,
    clipWorstRho: clipRes.wr, clipWorstErr: clipRes.we, clipShips,
    shipped: v9Ship ? v9Ship.label : 'none',
    shipMembers,
    shipHoldA: evalValue(shipTrainModel, tour.split.holdA, asOf),
    shipHoldB: evalValue(shipTrainModel, tour.split.holdB, asOf),
    shipPooled: evalValue(shipTrainModel, [...tour.split.holdA, ...tour.split.holdB], asOf),
  };

  const pooledResid = [...tour.split.holdA, ...tour.split.holdB].map((p) => Math.abs(predictValue(shipTrainModel, p, asOf) - yTrue(p)));
  const q80 = quantile(pooledResid, 0.8);
  const bandFactor = Math.exp(q80);
  const bandInside = pooledResid.filter((r) => r <= q80).length / pooledResid.length;

  /* Calibrated ranges: the signed residuals of the shipped train model
   * on the pooled held-out sets give the P25–P75 and P10–P90 quantiles;
   * coverage is measured on those same peers, never asserted. */
  const signedResid = [...tour.split.holdA, ...tour.split.holdB].map((p) => predictValue(shipTrainModel, p, asOf) - yTrue(p));
  const rangeQ = {
    q10: quantile(signedResid, 0.1),
    q25: quantile(signedResid, 0.25),
    q75: quantile(signedResid, 0.75),
    q90: quantile(signedResid, 0.9),
  };
  let in2575 = 0;
  let in1090 = 0;
  signedResid.forEach((r) => {
    if (r >= rangeQ.q25 && r <= rangeQ.q75) in2575++;
    if (r >= rangeQ.q10 && r <= rangeQ.q90) in1090++;
  });
  const rangeCover = { in2575: in2575 / signedResid.length, in1090: in1090 / signedResid.length, n: signedResid.length };

  /* Leave-one-out over every peer of the shipped record: each peer is
   * priced by the shipped configuration fitted on the other peers, and
   * by the flat multiple (their median) — the baseline every ladder on
   * the page is read against. */
  const peers = tour.peers;
  const looPred: number[] = [];
  const looFlat: number[] = [];
  peers.forEach((p, i) => {
    const rest = peers.filter((_, j) => j !== i);
    const predict = shipPredictor(rest);
    looPred.push(Math.log(p.tvl_usd) + predict(p));
    looFlat.push(Math.log(p.tvl_usd) + median(rest.map((q) => yTrain(q, t))));
  });
  const looTrue = peers.map((p) => Math.log(p.mcap_usd!));
  const loo = {
    shipMiss: Math.exp(median(looPred.map((x, i) => Math.abs(x - looTrue[i]!)))),
    flatMiss: Math.exp(median(looFlat.map((x, i) => Math.abs(x - looTrue[i]!)))),
    shipRho: spearman(looPred, looTrue),
    flatRho: spearman(looFlat, looTrue),
    n: peers.length,
  };

  /* Walk-forward: peers ordered by the day DefiLlama began tracking
   * them; the shipped configuration is fitted on the older half and
   * priced against the newer half it never saw. The snapshot carries
   * no token-launch date, so listing date is the time axis — the same
   * approximation every walk-forward on this snapshot makes. */
  const byDate = (a: Protocol, b: Protocol): number =>
    a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : a.slug < b.slug ? -1 : 1;
  const dated = peers.filter((p) => p.listed_at !== null).sort(byDate);
  const half = Math.floor(dated.length / 2);
  const older = dated.slice(0, half);
  const newer = dated.slice(half);
  const wfPredict = shipPredictor(older);
  const wfPred = newer.map((p) => Math.log(p.tvl_usd) + wfPredict(p));
  const wfFlatBase = median(older.map((q) => yTrain(q, t)));
  const wfFlat = newer.map((p) => Math.log(p.tvl_usd) + wfFlatBase);
  const wfTrue = newer.map((p) => Math.log(p.mcap_usd!));
  const walkForward = {
    shipMiss: Math.exp(median(wfPred.map((x, i) => Math.abs(x - wfTrue[i]!)))),
    flatMiss: Math.exp(median(wfFlat.map((x, i) => Math.abs(x - wfTrue[i]!)))),
    shipRho: spearman(wfPred, wfTrue),
    flatRho: spearman(wfFlat, wfTrue),
    nOlder: older.length,
    nNewer: newer.length,
    cutoff: newer[0]?.listed_at ?? '',
  };

  /* The placebo: another row's 7-day growth, assigned by slug hash, is
   * offered to the two shipped member designs on top of their kept
   * terms. It is rejected unless adding it improves BOTH held-out sets
   * by the gate's own thresholds — the same bar a real term faces. */
  const ctrl = new Map<string, number>();
  peers.forEach((p, i) => {
    let j = fnv(p.slug + '#placebo') % peers.length;
    if (j === i) j = (j + 1) % peers.length;
    ctrl.set(p.slug, growthUnit(peers[j]!));
  });
  controlOf = ctrl;
  const placebo: PlaceboLine[] = [];
  for (const design of ['C', 'E']) {
    const line = tour.designs.find((d) => d.design === design)!;
    const keptTerms = line.kept.filter((k): k is VTerm => FIT_TERMS.includes(k));
    /* When v10's widened construction ships, the control faces the
     * widened members, not the pair they replaced. */
    const fitMember = (terms: VTerm[]): ValueModel =>
      wideTrainSet !== null && wideTrainWts !== null
        ? (design === 'C'
          ? fitACClipW('C', wideTrainSet, terms, asOf, tour.meanLnTvl, t, wideTrainWts)
          : fitRidgeClipW(wideTrainSet, terms, asOf, tour.meanLnTvl, t, wideTrainWts))
        : fitShipTerms(design, tour.split.train, terms);
    const base = fitMember(keptTerms);
    const withCtrl = fitMember([...keptTerms, 'control']);
    const bA = evalValue(base, tour.split.holdA, asOf);
    const bB = evalValue(base, tour.split.holdB, asOf);
    const wA = evalValue(withCtrl, tour.split.holdA, asOf);
    const wB = evalValue(withCtrl, tour.split.holdB, asOf);
    const helps = (wA.spearman - bA.spearman >= GATE_RHO || bA.medAbsLogErr - wA.medAbsLogErr >= GATE_ERR)
      && (wB.spearman - bB.spearman >= GATE_RHO || bB.medAbsLogErr - wB.medAbsLogErr >= GATE_ERR);
    placebo.push({
      design, keptTerms: [...keptTerms],
      baseRhoA: bA.spearman, baseRhoB: bB.spearman, baseErrA: bA.medAbsLogErr, baseErrB: bB.medAbsLogErr,
      withRhoA: wA.spearman, withRhoB: wB.spearman, withErrA: wA.medAbsLogErr, withErrB: wB.medAbsLogErr,
      rejected: !helps,
    });
  }
  controlOf = new Map();

  /* The record: three gated runs. v1 is v5's candidate set, v2 adds the
   * two v6 terms, v3 is v2 with age as ln(1 + years). v6's ship rule
   * (the earlier run ships only if it beats the later on both holdouts
   * with a different kept set) decides between v1 and v2; v3 then ships
   * only if it beats that winner by >= 0.003 AUC on both holdouts. */
  const universe = snapshot.protocols.filter((p) => p.tvl_usd > 0);
  const os = splitBy(universe);
  const v1 = gateOdds(OTERMS_V1, os.train, os.holdA, os.holdB, asOf, tour.meanLnTvl, snapshot.floor_usd);
  const v2 = gateOdds(OTERMS_V2, os.train, os.holdA, os.holdB, asOf, tour.meanLnTvl, snapshot.floor_usd);
  const v3 = gateOdds(OTERMS_V3, os.train, os.holdA, os.holdB, asOf, tour.meanLnTvl, snapshot.floor_usd);
  const shipV1 = v1.keptAucA >= v2.keptAucA && v1.keptAucB >= v2.keptAucB && v1.kept.join() !== v2.kept.join();
  let shipRun = shipV1 ? v1 : v2;
  let oddsAgeForm = 'raw years';
  if (v3.keptAucA >= shipRun.keptAucA + 0.003 && v3.keptAucB >= shipRun.keptAucB + 0.003) {
    shipRun = v3;
    oddsAgeForm = 'ln(1 + years)';
  }

  /* v8's calibration test, on the shipped run's train-fitted model —
   * v9 adds a third remap (category × age-band offsets) to the same
   * bar: >= +0.003 AUC on BOTH holdouts and Brier no worse on either.
   * The isotonic map is monotone, so its AUC cannot move — it can
   * only win or lose on Brier, and the gate says that is not enough.
   * Among the remaps that pass, the one with the larger worst-holdout
   * Brier gain ships; a challenger must beat the standing winner's
   * gain by more than 0.001, so the simpler map keeps ties. */
  const labelsOf = (set: Protocol[]): number[] => set.map((p) => (hasToken(p) ? 1 : 0));
  const brierOf = (model: OddsModel, set: Protocol[]): number =>
    brier(set.map((p) => predictOdds(model, p, asOf, snapshot.floor_usd)), labelsOf(set));
  const rawAucA = shipRun.keptAucA;
  const rawAucB = shipRun.keptAucB;
  const rawBrierA = brierOf(shipRun.keptTrain, os.holdA);
  const rawBrierB = brierOf(shipRun.keptTrain, os.holdB);
  const isoModel: OddsModel = { ...shipRun.keptTrain, cal: fitIsotonic(shipRun.keptTrain, os.train, asOf, snapshot.floor_usd) };
  const catModel: OddsModel = { ...shipRun.keptTrain, cal: fitCatOffsets(shipRun.keptTrain, os.train, asOf, snapshot.floor_usd) };
  const caModel: OddsModel = { ...shipRun.keptTrain, cal: fitCatAgeOffsets(shipRun.keptTrain, os.train, asOf, snapshot.floor_usd) };
  const isoAucA = evalOdds(isoModel, os.holdA, asOf, snapshot.floor_usd).auc;
  const isoAucB = evalOdds(isoModel, os.holdB, asOf, snapshot.floor_usd).auc;
  const isoBrierA = brierOf(isoModel, os.holdA);
  const isoBrierB = brierOf(isoModel, os.holdB);
  const catAucA = evalOdds(catModel, os.holdA, asOf, snapshot.floor_usd).auc;
  const catAucB = evalOdds(catModel, os.holdB, asOf, snapshot.floor_usd).auc;
  const catBrierA = brierOf(catModel, os.holdA);
  const catBrierB = brierOf(catModel, os.holdB);
  const caAucA = evalOdds(caModel, os.holdA, asOf, snapshot.floor_usd).auc;
  const caAucB = evalOdds(caModel, os.holdB, asOf, snapshot.floor_usd).auc;
  const caBrierA = brierOf(caModel, os.holdA);
  const caBrierB = brierOf(caModel, os.holdB);
  const calPasses = (aA: number, aB: number, bA: number, bB: number): boolean =>
    aA >= rawAucA + 0.003 && aB >= rawAucB + 0.003 && bA <= rawBrierA && bB <= rawBrierB;
  /* Among the remaps that pass, the one with the larger worst-holdout
   * Brier gain ships (v8's rule); a challenger must beat the standing
   * winner's gain by more than 0.001 to displace it, so the simpler
   * map keeps ties. Order of consideration: category, category × age,
   * isotonic. */
  let calKind: 'iso' | 'cat' | 'catage' | null = null;
  let calGain = -Infinity;
  const calConsider = (kind: 'iso' | 'cat' | 'catage', ok: boolean, gain: number): void => {
    if (ok && gain > calGain + 0.001) {
      calGain = gain;
      calKind = kind;
    }
  };
  calConsider('cat', calPasses(catAucA, catAucB, catBrierA, catBrierB), Math.min(rawBrierA - catBrierA, rawBrierB - catBrierB));
  calConsider('catage', calPasses(caAucA, caAucB, caBrierA, caBrierB), Math.min(rawBrierA - caBrierA, rawBrierB - caBrierB));
  calConsider('iso', calPasses(isoAucA, isoAucB, isoBrierA, isoBrierB), Math.min(rawBrierA - isoBrierA, rawBrierB - isoBrierB));
  const attachCal = (model: OddsModel, trainSet: Protocol[]): OddsModel =>
    calKind === null ? model
      : {
        ...model,
        cal: calKind === 'iso' ? fitIsotonic(model, trainSet, asOf, snapshot.floor_usd)
          : calKind === 'cat' ? fitCatOffsets(model, trainSet, asOf, snapshot.floor_usd)
            : fitCatAgeOffsets(model, trainSet, asOf, snapshot.floor_usd),
      };
  const keptTrainCal = attachCal(shipRun.keptTrain, os.train);
  const shipCalAucA = evalOdds(keptTrainCal, os.holdA, asOf, snapshot.floor_usd).auc;
  const shipCalAucB = evalOdds(keptTrainCal, os.holdB, asOf, snapshot.floor_usd).auc;
  const shipCalBrierA = brierOf(keptTrainCal, os.holdA);
  const shipCalBrierB = brierOf(keptTrainCal, os.holdB);
  const calTest = {
    shipped: calKind === null ? 'none' : calKind === 'iso' ? 'isotonic bands' : calKind === 'cat' ? 'category offsets' : 'category × age-band offsets',
    rawAucA, rawAucB, rawBrierA, rawBrierB,
    isoAucA, isoAucB, isoBrierA, isoBrierB,
    catAucA, catAucB, catBrierA, catBrierB,
    caAucA, caAucB, caBrierA, caBrierB,
  };

  /* v9's recency test: the shipped logistic refit with its train
   * peers weighted by snapshot-relative age, at three half-lives,
   * each carrying the shipped calibration refit on the weighted
   * model. A weighting ships only if it passes the calibration gate
   * against the calibrated shipped record — ≥ +0.003 AUC on both
   * holdouts, Brier no worse on either — and among those that pass,
   * the larger worst-holdout Brier gain wins, by more than 0.001. */
  const recTried: { hl: number; aucA: number; aucB: number; brierA: number; brierB: number; passes: boolean }[] = [];
  let recShip: { hl: number; gain: number } | null = null;
  for (const hl of [365.25, 730.5, 1461]) {
    const wm = attachCal(
      fitOdds(os.train, shipRun.kept, asOf, tour.meanLnTvl, snapshot.floor_usd, recencyWeights(os.train, asOf, hl)),
      os.train,
    );
    const aA = evalOdds(wm, os.holdA, asOf, snapshot.floor_usd).auc;
    const aB = evalOdds(wm, os.holdB, asOf, snapshot.floor_usd).auc;
    const bA = brierOf(wm, os.holdA);
    const bB = brierOf(wm, os.holdB);
    const passes = aA >= shipCalAucA + 0.003 && aB >= shipCalAucB + 0.003 && bA <= shipCalBrierA && bB <= shipCalBrierB;
    recTried.push({ hl, aucA: aA, aucB: aB, brierA: bA, brierB: bB, passes });
    if (passes) {
      const gain = Math.min(shipCalBrierA - bA, shipCalBrierB - bB);
      if (recShip === null || gain > recShip.gain + 0.001) recShip = { hl, gain };
    }
  }
  const recencyTest = { shipped: recShip !== null, halfLifeDays: recShip ? recShip.hl : 0, tried: recTried };
  const fitRecordBase = (trainSet: Protocol[]): OddsModel =>
    recShip
      ? fitOdds(trainSet, shipRun.kept, asOf, tour.meanLnTvl, snapshot.floor_usd, recencyWeights(trainSet, asOf, recShip.hl))
      : fitOdds(trainSet, shipRun.kept, asOf, tour.meanLnTvl, snapshot.floor_usd);
  const fitRecordCal = (trainSet: Protocol[]): OddsModel => attachCal(fitRecordBase(trainSet), trainSet);
  const keptTrainFinal = fitRecordCal(os.train);
  const oddsFinal = fitRecordCal(universe);
  let oddsAucA = evalOdds(keptTrainFinal, os.holdA, asOf, snapshot.floor_usd).auc;
  let oddsAucB = evalOdds(keptTrainFinal, os.holdB, asOf, snapshot.floor_usd).auc;
  const shipFinBrierA = brierOf(keptTrainFinal, os.holdA);
  const shipFinBrierB = brierOf(keptTrainFinal, os.holdB);

  /* The shipped record's Brier scores: on the pooled hash holdouts
   * against the base rate, under ten hash folds over the whole
   * universe, and walk-forward by listing date. Every family refits
   * the shipped construction (calibration, and recency weighting if
   * it shipped) on its own training part, so the printed scores
   * describe the shipped probabilities. The families are computed by
   * one helper so the stump challenger, if it ships, is scored by
   * exactly the same code. */
  const datedUni = universe.filter((p) => p.listed_at !== null).sort(byDate);
  const oHalf = Math.floor(datedUni.length / 2);
  const oOlder = datedUni.slice(0, oHalf);
  const oNewer = datedUni.slice(oHalf);
  const brierFamilies = (fitOn: (trainSet: Protocol[]) => (p: Protocol) => number) => {
    const pooledHold = [...os.holdA, ...os.holdB];
    const trainPred = fitOn(os.train);
    const holdScores = pooledHold.map((p) => trainPred(p));
    const holdLabels = pooledHold.map((p) => (hasToken(p) ? 1 : 0));
    const foldPred = new Array<number>(universe.length).fill(0);
    for (let fold = 0; fold < 10; fold++) {
      const tr = universe.filter((p) => fnv(p.slug + '#fold10') % 10 !== fold);
      const te = universe.map((p, i) => [p, i] as [Protocol, number]).filter(([p]) => fnv(p.slug + '#fold10') % 10 === fold);
      if (!te.length) continue;
      const pred = fitOn(tr);
      for (const [p, i] of te) foldPred[i] = pred(p);
    }
    const uniLabels = universe.map((p) => (hasToken(p) ? 1 : 0));
    const wfPred = fitOn(oOlder);
    const wfScores = oNewer.map((p) => wfPred(p));
    const wfLabels = oNewer.map((p) => (hasToken(p) ? 1 : 0));
    const oBase = oOlder.filter(hasToken).length / oOlder.length;
    return {
      hold: brier(holdScores, holdLabels),
      holdBase: brier(pooledHold.map(() => shipRun.keptTrain.base), holdLabels),
      tenFold: brier(foldPred, uniLabels),
      tenFoldAuc: auc(foldPred, uniLabels),
      walkForward: brier(wfScores, wfLabels),
      walkForwardBase: brier(oNewer.map(() => oBase), wfLabels),
      wfOlder: oOlder.length,
      wfNewer: oNewer.length,
    };
  };
  let oddsBrier = brierFamilies((ts) => {
    const m = fitRecordCal(ts);
    return (p) => predictOdds(m, p, asOf, snapshot.floor_usd);
  });

  /* v9's stump challenger: the deterministic ensemble must clear the
   * record's own gate against the final logistic construction on both
   * holdouts AND beat its walk-forward Brier — the time-ordered
   * family is the one a flexible model can most easily fool on random
   * splits, so it gets its own leg. */
  const evalBoostSet = (m: BoostModel, set: Protocol[]): { auc: number; brier: number } => {
    const scores = set.map((p) => predictBoost(m, p, asOf));
    const labels = labelsOf(set);
    return { auc: auc(scores, labels), brier: brier(scores, labels) };
  };
  const boostTrain = fitBoost(os.train, asOf, tour.meanLnTvl, snapshot.floor_usd);
  const bTrA = evalBoostSet(boostTrain, os.holdA);
  const bTrB = evalBoostSet(boostTrain, os.holdB);
  const boostOlder = fitBoost(oOlder, asOf, tour.meanLnTvl, snapshot.floor_usd);
  const boostWfBrier = brier(
    oNewer.map((p) => predictBoost(boostOlder, p, asOf)),
    oNewer.map((p) => (hasToken(p) ? 1 : 0)),
  );
  const boostShips = bTrA.auc >= oddsAucA + 0.003 && bTrB.auc >= oddsAucB + 0.003
    && bTrA.brier <= shipFinBrierA && bTrB.brier <= shipFinBrierB
    && boostWfBrier < oddsBrier.walkForward;
  const boostTest = {
    aucA: bTrA.auc, aucB: bTrB.auc, brierA: bTrA.brier, brierB: bTrB.brier,
    wfBrier: boostWfBrier, rounds: BOOST_ROUNDS, shipped: boostShips,
  };
  let trainRecord: RecordModel;
  let fullRecord: RecordModel;
  let recordName: string;
  if (boostShips) {
    trainRecord = { kind: 'boost', model: boostTrain };
    fullRecord = { kind: 'boost', model: fitBoost(universe, asOf, tour.meanLnTvl, snapshot.floor_usd) };
    oddsBrier = brierFamilies((ts) => {
      const m = fitBoost(ts, asOf, tour.meanLnTvl, snapshot.floor_usd);
      return (p) => predictBoost(m, p, asOf);
    });
    oddsAucA = bTrA.auc;
    oddsAucB = bTrB.auc;
    recordName = `deterministic stump ensemble (${BOOST_ROUNDS} rounds)`;
  } else {
    trainRecord = { kind: 'logistic', model: keptTrainFinal };
    fullRecord = { kind: 'logistic', model: oddsFinal };
    recordName = 'gated logistic'
      + (calKind === 'catage' ? ' + category × age-band offsets' : calKind === 'cat' ? ' + category offsets' : calKind === 'iso' ? ' + isotonic bands' : '')
      + (recShip ? `, recency-weighted (half-life ${recShip.hl} days)` : '');
  }

  /* v8's direct-EV test: the two-stage product (the shipped value
   * configuration's train fit × the shipped record's train fit, with
   * any shipped calibration) against the gated direct pair's average,
   * on the direct record's own hash holdouts. The direct model ships
   * only if it wins BOTH worst-holdout metrics. */
  const evRecord = universe.filter((p) => realizedEV(p) !== null);
  const es = splitBy(evRecord);
  const uniMean = evRecord.reduce((s, p) => s + Math.log(p.tvl_usd), 0) / evRecord.length;
  const gdC = gateDirect('C', es.train, es.holdA, es.holdB, asOf, uniMean);
  const gdE = gateDirect('E', es.train, es.holdA, es.holdB, asOf, uniMean);
  const ev2Train = blankModel('AVG', 'EV2', [], uniMean);
  ev2Train.models = [gdC.model, gdE.model];
  const twoStagePred = (p: Protocol): number =>
    Math.max(0, p.tvl_usd * Math.exp(predictValue(shipTrainModel, p, asOf))) * predictRecord(trainRecord, p, asOf, snapshot.floor_usd);
  const dirPred = (p: Protocol): number => predictEV(ev2Train, p, asOf);
  const twoA = evalEVSet(twoStagePred, es.holdA);
  const twoB = evalEVSet(twoStagePred, es.holdB);
  const dirA = evalEVSet(dirPred, es.holdA);
  const dirB = evalEVSet(dirPred, es.holdB);
  /* The same comparison inside the launched subset of the pooled
   * holdouts: the board ranks protocols that have not launched yet, so
   * how each construction orders the peers that DID launch is the part
   * of the test that speaks to the board's own ranking. Printed beside
   * the headline numbers, never instead of them. */
  const pooledEvHold = [...es.holdA, ...es.holdB];
  const launchedHold = pooledEvHold.filter((p) => realizedEV(p)! > 0);
  const twoL = evalEVSet(twoStagePred, launchedHold);
  const dirL = evalEVSet(dirPred, launchedHold);
  /* The ship rule has a second leg, stated here before the numbers are
   * read: the direct model must ALSO order the launched peers at least
   * as well as the two-stage product does. The headline metrics are
   * dominated by the record's zeros — a model that predicts ~0 for
   * every pre-token row wins them by construction — while the board
   * ranks nothing but pre-token rows, so the launched subset is the
   * part of the test that speaks to the board's own ranking. */
  const evShips = Math.min(dirA.rho, dirB.rho) > Math.min(twoA.rho, twoB.rho)
    && Math.max(dirA.medErr, dirB.medErr) < Math.max(twoA.medErr, twoB.medErr)
    && dirL.rho >= twoL.rho && dirL.medErr <= twoL.medErr;
  let directModel: ValueModel | null = null;
  let evRangeQ = { q25: 0, q75: 0 };
  if (evShips) {
    const full = blankModel('AVG', 'EV2', [], uniMean);
    full.models = [
      fitDirectAC(evRecord, gdC.kept, asOf, uniMean),
      fitDirectRidge(evRecord, gdE.kept, asOf, uniMean),
    ];
    directModel = full;
    const resid = [...es.holdA, ...es.holdB].map((p) => Math.log(dirPred(p) + 1) - Math.log(realizedEV(p)! + 1));
    evRangeQ = { q25: quantile(resid, 0.25), q75: quantile(resid, 0.75) };
  }
  const evTest = {
    n: evRecord.length,
    excluded: universe.length - evRecord.length,
    twoRhoA: twoA.rho, twoRhoB: twoB.rho, twoErrA: twoA.medErr, twoErrB: twoB.medErr,
    dirRhoA: dirA.rho, dirRhoB: dirB.rho, dirErrA: dirA.medErr, dirErrB: dirB.medErr,
    keptC: [...gdC.kept], keptE: [...gdE.kept],
    shipped: evShips,
    launchedN: launchedHold.length,
    twoRhoLaunched: twoL.rho, dirRhoLaunched: dirL.rho,
    twoErrLaunched: twoL.medErr, dirErrLaunched: dirL.medErr,
  };

  /* v9's ranking test: rank the holdout peers by the plain product,
   * then by the downside-adjusted product — each peer's EV scaled by
   * its own category's P25/P50 residual factor, the category's signed
   * held-out residuals shrunk toward the global quantiles by its peer
   * count. The score is the realized value (the peers' actual market
   * caps) captured by the top 20 under each ordering. The adjusted
   * ordering ships only if it captures more on BOTH holdouts — and
   * only while the two-stage product is what ships, since the factor
   * is defined on its residuals. */
  const pooledPeers = [...tour.split.holdA, ...tour.split.holdB];
  const q25g = quantile(signedResid, 0.25);
  const q50g = quantile(signedResid, 0.5);
  const catResid = new Map<string, number[]>();
  pooledPeers.forEach((p, i) => {
    const k = catKey(p);
    const l = catResid.get(k) ?? [];
    l.push(signedResid[i]!);
    catResid.set(k, l);
  });
  const catFactor = new Map<string, number>();
  for (const [k, l] of catResid) {
    const w = l.length / (l.length + 6);
    const q25 = w * quantile(l, 0.25) + (1 - w) * q25g;
    const q50 = w * quantile(l, 0.5) + (1 - w) * q50g;
    catFactor.set(k, Math.exp(q25 - q50));
  }
  const globalFactor = Math.exp(q25g - q50g);
  const rankFactor = new Map<string, number>();
  for (const p of snapshot.protocols) rankFactor.set(p.slug, catFactor.get(catKey(p)) ?? globalFactor);
  const captureTop = (set: Protocol[], adj: boolean): number => {
    const scoredPe = set.map((p) => ({ p, s: twoStagePred(p) * (adj ? rankFactor.get(p.slug)! : 1) }));
    scoredPe.sort((a, b) => b.s - a.s);
    return scoredPe.slice(0, 20).reduce((s, x) => s + x.p.mcap_usd!, 0);
  };
  const plainA = captureTop(tour.split.holdA, false);
  const riskA = captureTop(tour.split.holdA, true);
  const plainB = captureTop(tour.split.holdB, false);
  const riskB = captureTop(tour.split.holdB, true);
  const rankShips = !evShips && riskA > plainA && riskB > plainB;
  const rankTest = { plainA, riskA, plainB, riskB, shipped: rankShips };

  /* v10's stacked ranking test. Every version so far has combined
   * the two stages by a fixed product (v9: value × record × the
   * downside factor). The stack replaces the fixed product with a
   * small ridge meta-learner over the stages' own outputs — the
   * value model's log multiple, the record's logit, size, and the
   * downside factor — fitted to the peers' realized ln market cap.
   * Its training features are CROSS-FITTED: five hash folds over the
   * train peers, each fold's value leg priced by the shipped
   * configuration fitted on the other four, so no peer's feature
   * comes from a model that saw it. (The record leg is the shipped
   * train fit for both constructions — the same leg the baseline
   * product uses — so the comparison stays between the two ways of
   * combining, not between two records.) The gate, stated before
   * the numbers: against the shipped construction (the plain
   * product, downside-adjusted while that adjustment ships) the
   * stack must be no worse on worst-holdout ρ AND worst-holdout
   * median |log err| of the implied EV, strictly better on one,
   * and capture at least as much realized value in the top 20 on
   * BOTH holdouts. It ships only while the two-stage construction
   * ships — it is a way of combining those stages, not a third
   * model beside the direct one. */
  const shipScorePred = (p: Protocol): number =>
    twoStagePred(p) * (rankShips ? (rankFactor.get(p.slug) ?? globalFactor) : 1);
  const factorOf = (p: Protocol): number => rankFactor.get(p.slug) ?? globalFactor;
  const stackFeats = (logMult: number, rec: number, p: Protocol): number[] =>
    stackFeatures(logMult, rec, factorOf(p), p.tvl_usd, tour.meanLnTvl);
  const crossFitLogMult = (peerSetIn: Protocol[]): Map<string, number> => {
    const out = new Map<string, number>();
    for (let fold = 0; fold < 5; fold++) {
      const rest = peerSetIn.filter((p) => fnv(p.slug + '#stack') % 5 !== fold);
      const held = peerSetIn.filter((p) => fnv(p.slug + '#stack') % 5 === fold);
      if (!held.length) continue;
      const pred = shipPredictor(rest);
      for (const p of held) out.set(p.slug, pred(p));
    }
    return out;
  };
  const trainPeers = tour.split.train;
  const oofTrain = crossFitLogMult(trainPeers);
  const metaTrain = fitStack(
    trainPeers.map((p) => stackFeats(oofTrain.get(p.slug)!, predictRecord(trainRecord, p, asOf, snapshot.floor_usd), p)),
    trainPeers.map((p) => Math.log(p.mcap_usd!)),
  );
  const stackPredTrain = (p: Protocol): number =>
    Math.exp(predictStack(metaTrain, stackFeats(predictValue(shipTrainModel, p, asOf), predictRecord(trainRecord, p, asOf, snapshot.floor_usd), p)));
  const captureWith = (pred: (p: Protocol) => number, set: Protocol[]): number => {
    const scoredSet = set.map((p) => ({ p, s: pred(p) }));
    scoredSet.sort((a, b) => b.s - a.s);
    return scoredSet.slice(0, 20).reduce((s, x) => s + x.p.mcap_usd!, 0);
  };
  const sBaseA = evalEVSet(shipScorePred, tour.split.holdA);
  const sBaseB = evalEVSet(shipScorePred, tour.split.holdB);
  const sStA = evalEVSet(stackPredTrain, tour.split.holdA);
  const sStB = evalEVSet(stackPredTrain, tour.split.holdB);
  const capBaseA = captureWith(shipScorePred, tour.split.holdA);
  const capStA = captureWith(stackPredTrain, tour.split.holdA);
  const capBaseB = captureWith(shipScorePred, tour.split.holdB);
  const capStB = captureWith(stackPredTrain, tour.split.holdB);
  const stackShips = !evShips
    && Math.min(sStA.rho, sStB.rho) >= Math.min(sBaseA.rho, sBaseB.rho)
    && Math.max(sStA.medErr, sStB.medErr) <= Math.max(sBaseA.medErr, sBaseB.medErr)
    && (Math.min(sStA.rho, sStB.rho) > Math.min(sBaseA.rho, sBaseB.rho)
      || Math.max(sStA.medErr, sStB.medErr) < Math.max(sBaseA.medErr, sBaseB.medErr))
    && capStA >= capBaseA && capStB >= capBaseB;
  let stackModel: StackModel | null = null;
  if (stackShips) {
    /* The deployed meta-learner is refit on all peers the same way:
     * cross-fitted value features, the shipped train record's
     * probabilities, realized caps as the target. At board time it
     * reads the full fits of both stages — the same train-evidence,
     * full-deployment pattern the two-stage board itself uses. */
    const oofAll = crossFitLogMult(tour.peers);
    stackModel = fitStack(
      tour.peers.map((p) => stackFeats(oofAll.get(p.slug)!, predictRecord(trainRecord, p, asOf, snapshot.floor_usd), p)),
      tour.peers.map((p) => Math.log(p.mcap_usd!)),
    );
  }
  const stackTest = {
    baseRhoA: sBaseA.rho, baseRhoB: sBaseB.rho, baseErrA: sBaseA.medErr, baseErrB: sBaseB.medErr,
    stackRhoA: sStA.rho, stackRhoB: sStB.rho, stackErrA: sStA.medErr, stackErrB: sStB.medErr,
    capBaseA, capStA, capBaseB, capStB, shipped: stackShips,
  };

  /* The peers' record by age: of the dated protocols in each age band,
   * the share that record a token. Printed on the page as the record
   * behind the record. */
  const bands: { band: string; lo: number; hi: number }[] = [
    { band: '0 to 1 years', lo: 0, hi: 1 },
    { band: '1 to 2 years', lo: 1, hi: 2 },
    { band: '2 to 3 years', lo: 2, hi: 3 },
    { band: '3 years or more', lo: 3, hi: Number.POSITIVE_INFINITY },
  ];
  const ageRecord = bands.map((b) => {
    const inBand = universe.filter((p) => {
      const a = ageYears(p, asOf);
      return a !== null && a >= b.lo && a < b.hi;
    });
    const tokened = inBand.filter(hasToken).length;
    return { band: b.band, n: inBand.length, tokened, share: inBand.length ? tokened / inBand.length : 0 };
  });
  const ageRecordUndated = universe.filter((p) => p.listed_at === null).length;

  return {
    value,
    record: fullRecord,
    meanLnTvl: tour.meanLnTvl,
    peerSet: new Set(tour.peers.map((p) => p.slug)),
    evMode: evShips ? 'direct' : 'two-stage',
    directModel,
    rankFactor,
    stackModel,
    fit: {
      peers: tour.peers.length,
      split: { train: tour.split.train.length, holdA: tour.split.holdA.length, holdB: tour.split.holdB.length },
      treatments: tour.treatments,
      treatment: tour.treatment.id,
      designs: tour.designs,
      designsBench: tourBench.designs,
      chosenDesign: tour.chosenDesign,
      chosenKind: tour.chosenKind,
      chosenMembers: tour.chosenMembers,
      keptTerms: tour.keptTerms,
      valueV8: {
        design: tourV8.chosenDesign,
        members: tourV8.chosenMembers,
        keptTerms: tourV8.keptTerms,
        worstRho: worstRho(v8Line),
        worstErr: worstErr(v8Line),
        shipped: shipV8Value,
      },
      v3HoldA: tour.v3HoldA,
      v3HoldB: tour.v3HoldB,
      chosenHoldA: chosenLine.holdA,
      chosenHoldB: chosenLine.holdB,
      chosenPooled: chosenLine.pooled,
      bandFactor,
      bandInside,
      loo,
      walkForward,
      placebo,
      rangeQ,
      rangeCover,
      oddsUniverse: universe.length,
      oddsTokened: universe.filter(hasToken).length,
      oddsSplit: { train: os.train.length, holdA: os.holdA.length, holdB: os.holdB.length },
      oddsKept: [...shipRun.kept],
      oddsTerms: v2.terms,
      oddsV1Kept: [...v1.kept],
      oddsV1Terms: v1.terms,
      oddsAucA,
      oddsAucB,
      oddsFullAucA: shipRun === v2 ? v2.fullAucA : shipRun === v3 ? v3.fullAucA : v1.fullAucA,
      oddsFullAucB: shipRun === v2 ? v2.fullAucB : shipRun === v3 ? v3.fullAucB : v1.fullAucB,
      oddsV1AucA: v1.keptAucA,
      oddsV1AucB: v1.keptAucB,
      oddsV3Kept: [...v3.kept],
      oddsV3Terms: v3.terms,
      oddsV3AucA: v3.keptAucA,
      oddsV3AucB: v3.keptAucB,
      oddsAgeForm,
      oddsBrier,
      calTest,
      valueV9,
      recencyTest,
      boostTest,
      rankTest,
      wideTest,
      stackTest,
      recordName,
      evTest,
      evMode: evShips ? 'direct' : 'two-stage',
      evRangeQ,
      ageRecord,
      ageRecordUndated,
    },
  };
}

/* ================= the launch screen ================= */

function isPreToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

const NOT_A_LAUNCH = new Set([
  'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIX = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = / (V2|v2|2\.0|V3|v3|3\.0)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** The watchlist's own rule, applied at every TVL (unchanged from v3). */
function isLaunchCandidate(p: Protocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && NOT_A_LAUNCH.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  for (const ex of EXCHANGE_PREFIX) {
    if (p.name === ex || p.name.startsWith(ex + ' ')) return false;
  }
  return true;
}

/* ================= farm plans =================
 * The plans are built around the protocol's own snapshot record: its
 * category's mechanic, its chains by name, its TVL tier, its tokenless
 * age and 7-day direction, its fitted record score and its price range.
 * Every step names a concrete cost and a concrete time. Nothing here
 * claims a fact the snapshot does not carry — no invented points
 * programs, no invented deadlines. v7 also totals each plan — active
 * hours, a one-off setup cost and a weekly running cost — from the same
 * figures the step text states, so the board's plan summary and the
 * verdict's fee line are the plan's own numbers, not a second estimate.
 */

const CHAIN_GAS: Record<string, string> = {
  Ethereum: 'Ethereum mainnet gas, roughly $2-8 per transaction at quiet times',
  Arbitrum: 'Arbitrum gas, usually under $0.25 per transaction',
  Base: 'Base gas, usually under $0.10 per transaction',
  Optimism: 'Optimism gas, usually under $0.25 per transaction',
  Polygon: 'Polygon gas, usually under $0.05 per transaction',
  BSC: 'BNB Chain gas, usually under $0.20 per transaction',
  Solana: 'Solana fees, a fraction of a cent per transaction',
  Avalanche: 'Avalanche gas, usually under $0.50 per transaction',
};

function gasNote(p: Protocol): { chain: string; note: string } {
  for (const chain of p.chains) {
    const note = CHAIN_GAS[chain];
    if (note) return { chain, note };
  }
  return { chain: p.chains[0] ?? 'its main chain', note: 'gas on its main chain, usually a few dollars per transaction at most' };
}

/** One-off setup cost (wallet funding + first transactions) by the most
 * expensive chain the plan touches — the same magnitudes the gas notes
 * in the step text describe. */
function setupCostUsd(p: Protocol): number {
  const tiers: Record<string, number> = {
    Ethereum: 18, Solana: 1, BSC: 2, Arbitrum: 2, Base: 2, Optimism: 2, Polygon: 2, Avalanche: 3,
  };
  let best: number | null = null;
  for (const chain of p.chains) {
    const v = tiers[chain];
    if (v !== undefined) best = best === null ? v : Math.max(best, v);
  }
  return best ?? 6;
}

/** Weekly running cost (gas + product fees at the plan's own sizes). */
function weeklyCostUsd(p: Protocol): number {
  if (p.tvl_usd >= 500_000_000) return 9;
  if (p.tvl_usd >= 100_000_000) return 6;
  if (p.tvl_usd >= 25_000_000) return 4;
  return 3;
}

function sizeTier(p: Protocol): { stake: string; volume: string } {
  if (p.tvl_usd >= 500_000_000) return { stake: '$500-2,000', volume: '$1,000+' };
  if (p.tvl_usd >= 100_000_000) return { stake: '$250-1,000', volume: '$500+' };
  if (p.tvl_usd >= 25_000_000) return { stake: '$100-500', volume: '$250+' };
  return { stake: '$50-250', volume: '$100+' };
}

const CORE_ACTION: Record<string, string> = {
  Dexs: 'swap through the exchange itself, not an aggregator, so the trades land in its own volume',
  'Dexs Derivatives': 'open and close small perpetual positions on the venue itself, paying real trading fees',
  Derivatives: 'open and close small perpetual positions on the venue itself, paying real trading fees',
  Lending: 'supply an asset and borrow a small amount against it, so both sides of the market record your wallet',
  'Risk Curators': 'deposit into one of the lending vaults it curates and leave the position open so yield accrues to your wallet',
  'Yield Aggregator': 'deposit into one of its vaults and leave the position open so yield accrues to your wallet',
  Yield: 'deposit into one of its yield positions and leave it open so the yield accrues to your wallet',
  Bridge: 'bridge funds across with the bridge itself, in both directions, on separate days',
  'Cross Chain Bridge': 'bridge funds across with the bridge itself, in both directions, on separate days',
  'Liquid Staking': 'stake through the protocol and hold the liquid staking token it issues in your wallet',
  'Liquid Restaking': 'restake through the protocol and hold the receipt token it issues in your wallet',
  Restaking: 'stake or restake through the protocol and hold the receipt it issues in your wallet',
  'Staking Pool': 'stake through the pool and hold the position in your wallet',
  CDP: 'open a small collateralised position and mint a little of its stablecoin against it',
  'CDP Manager': 'open a small collateralised position in one of the vaults it manages and mint a little stablecoin against it',
  'RWA Lending': 'supply funds to one of its real-world-asset pools and hold the position to term',
  RWA: 'supply funds to one of its real-world-asset pools and hold the position to term',
  'Onchain Capital Allocator': 'deposit into one of its allocation vaults and leave the position open so returns accrue to your wallet',
  'Basis Trading': 'open the cash-and-carry basis position it runs, at the size it asks for, and leave it open',
  'Liquidity Manager': 'deposit into one of the liquidity positions it manages and leave it open so fees accrue to your wallet',
  'NFT Marketplace': 'list and buy through the marketplace itself so both sides record your wallet',
  Gaming: 'play the game with a funded wallet and complete its regular seasonal activities',
  'Prediction Market': 'take small positions on both sides of its markets over time, at prices you can defend',
  Insurance: 'buy a small cover policy, or supply a little capital to one of its underwriting pools',
  Chain: 'bridge a little funds onto the chain and transact there: swaps, transfers and its native apps',
  Payments: 'make real payments through it: send and receive with the farming wallet in ordinary amounts',
  'Crypto Card Issuer': 'order its card if it offers one and route a little ordinary spending through it',
};

function coreAction(p: Protocol): string {
  return (
    CORE_ACTION[p.category ?? ''] ??
    'use the protocol\'s main product with your own wallet, in the ordinary way a real user would'
  );
}

type Family = 'lending' | 'dex' | 'perps' | 'restaking' | 'yield' | 'bridge' | 'generic';

const FAMILY_OF: Record<string, Family> = {
  Lending: 'lending',
  'Uncollateralized Lending': 'lending',
  'RWA Lending': 'lending',
  'Risk Curators': 'lending',
  'Collateral Markets': 'lending',
  'Collateral Management': 'lending',
  Dexs: 'dex',
  'Liquidity Manager': 'dex',
  Derivatives: 'perps',
  'Dexs Derivatives': 'perps',
  Options: 'perps',
  'Options Vault': 'perps',
  Synthetics: 'perps',
  'Interest Rate Derivatives': 'perps',
  Restaking: 'restaking',
  'Liquid Restaking': 'restaking',
  'Liquid Staking': 'restaking',
  'Staking Pool': 'restaking',
  'Anchor BTC': 'restaking',
  'Decentralized BTC': 'restaking',
  Yield: 'yield',
  'Yield Aggregator': 'yield',
  CDP: 'yield',
  'CDP Manager': 'yield',
  'Dual-Token Stablecoin': 'yield',
  'Algo-Stables': 'yield',
  'Stablecoin Issuer': 'yield',
  'Stablecoin Wrapper': 'yield',
  'Basis Trading': 'yield',
  'Leveraged Farming': 'yield',
  Farm: 'yield',
  'Onchain Capital Allocator': 'yield',
  RWA: 'yield',
  CeDeFi: 'yield',
  Indexes: 'yield',
  Bridge: 'bridge',
  'Cross Chain Bridge': 'bridge',
  'Canonical Bridge': 'bridge',
};

function familyOf(p: Protocol): Family {
  return FAMILY_OF[p.category ?? ''] ?? 'generic';
}

const PLAN_KIND: Record<string, string> = {
  Dexs: 'Swaps and liquidity',
  'Dexs Derivatives': 'Perpetual trades',
  Derivatives: 'Perpetual trades',
  Options: 'Options trades',
  'Options Vault': 'Options vault',
  Lending: 'Supply and borrow',
  'Uncollateralized Lending': 'Supply to pools',
  'Risk Curators': 'Curated vault',
  'Yield Aggregator': 'Vault deposit',
  Yield: 'Vault deposit',
  Farm: 'Vault deposit',
  'Liquidity Manager': 'Managed liquidity',
  CDP: 'Mint against collateral',
  'CDP Manager': 'Mint against collateral',
  'Stablecoin Issuer': 'Hold and spend the coin',
  'Dual-Token Stablecoin': 'Hold and spend the coin',
  'Algo-Stables': 'Hold and spend the coin',
  'Stablecoin Wrapper': 'Hold and spend the coin',
  Bridge: 'Bridge both ways',
  'Cross Chain Bridge': 'Bridge both ways',
  'Canonical Bridge': 'Bridge both ways',
  'Liquid Staking': 'Stake and hold',
  'Liquid Restaking': 'Restake and hold',
  Restaking: 'Restake and hold',
  'Staking Pool': 'Stake and hold',
  'RWA Lending': 'Supply to RWA pools',
  RWA: 'Tokenised asset',
  'Onchain Capital Allocator': 'Allocation vault',
  'Basis Trading': 'Basis position',
  'NFT Marketplace': 'List and buy',
  Gaming: 'Play the seasons',
  'Prediction Market': 'Take positions',
  Insurance: 'Buy cover / underwrite',
  Chain: 'Transact on the chain',
  Payments: 'Payment channel',
  'Crypto Card Issuer': 'Card spending',
};

const FAMILY_KIND: Record<Family, string> = {
  lending: 'Supply and borrow',
  dex: 'Swaps and liquidity',
  perps: 'Perpetual trades',
  restaking: 'Stake and hold',
  yield: 'Vault deposit',
  bridge: 'Bridge both ways',
  generic: 'Core product',
};

function planKind(p: Protocol): string {
  return PLAN_KIND[p.category ?? ''] ?? FAMILY_KIND[familyOf(p)];
}

function familyStepA(p: Protocol, fam: Family, small: string, gas: string): string {
  switch (fam) {
    case 'lending':
      return `Borrow against your supply on ${p.name}: take a small stablecoin loan at under 40% of the borrowing limit, and either hold it or loop it back as supply exactly once. Cost: borrow interest, typically 2-8% APR on the borrowed slice, so a $200 loan costs under $2 a month. Time: 10 minutes, then a weekly health-factor check.`;
    case 'dex':
      return `Provide liquidity on ${p.name}: open a small position in one of its main pairs with ${small} split across both assets, in a range you can leave alone for weeks. Cost: the swap and mint gas (${gas}); the position itself can lose to impermanent loss, so keep it small. Time: 20 minutes.`;
    case 'perps':
      return `Trade both sides over time on ${p.name}: open long and short positions on different days and hold each at least a day, so the record is a trader's, not a single punt. Cost: taker fees plus funding, roughly $3-10 a week at the position sizes above. Time: 15 minutes a session.`;
    case 'restaking':
      return `Hold the receipt from ${p.name}: keep the staking or restaking receipt in the farming wallet for at least eight weeks without selling or moving it, and claim whatever it pays into the same wallet. Cost: no running cost beyond the first gas; the stake sits behind the underlying unbonding period. Time: 5 minutes a month to check.`;
    case 'yield':
      return `Use ${p.name}'s second market: for a CDP that means minting a little of its stablecoin against your collateral; for a vault, a second vault running a different strategy; for a stablecoin, holding and spending the coin itself. Size it at ${small}. Cost: mint or deposit fees plus gas (${gas}). Time: 15-20 minutes.`;
    case 'bridge':
      return `Bridge in both directions on separate days through ${p.name}, varying the asset and the route: a stablecoin one week, the chain's gas token the next, each hop at the size above or more so the transfers clear the noise. Cost: bridge fees plus gas on both chains, roughly $2-10 a round trip. Time: 10 minutes a hop.`;
    default:
      return `Go one level deeper than the front door: use ${p.name}'s secondary feature — its app section, staking, governance, quests page or partner integration, whichever it has — with a small amount (${small}), so more than one product surface records the wallet. Cost: the product's own fees. Time: 30-45 minutes once.`;
  }
}

function familyStepB(p: Protocol, fam: Family, small: string, gas: string): string {
  switch (fam) {
    case 'lending':
      return `Work a second market or asset ${p.name} offers: supply a different asset (the chain's gas token beside a stablecoin, say) or join its isolated or efficiency-mode market if it has one, with ${small}, so both markets record the wallet. Cost: one more round of gas (${gas}). Time: 15 minutes.`;
    case 'dex':
      return `Trade through ${p.name} weekly in both directions, and if it runs a points or quests page, complete the trading quests it lists from the same wallet. Cost: swap fees on the weekly volume above, usually a few dollars. Time: 10-15 minutes a week.`;
    case 'perps':
      return `Use ${p.name}'s second surface: its liquidity or vault pool, isolated-margin mode or options desk, whichever it runs, with ${small} committed for at least a month. Cost: the deposit stays yours; vault shares can dip when traders win against the pool. Time: 15 minutes to set up.`;
    case 'restaking':
      return `Add the second layer ${p.name} offers: restake the receipt into its restaking layer, or delegate part of the position to one of its operators or services if it runs them. Cost: one more transaction of gas (${gas}); slashing risk, though rare, is real and shared with the operator you pick. Time: 15 minutes.`;
    case 'yield':
      return `Let the yield on ${p.name} compound untouched for at least eight weeks and harvest or claim rewards only into the same wallet, so the balance history shows a holder, not a flipper. Cost: nothing but patience. Time: 5 minutes a month to check the position and the peg.`;
    case 'bridge':
      return `Use the destination chain after you land through ${p.name}: make one real transaction there — a swap or a deposit — before bridging back, so the record is usage and not just transit. Cost: destination gas, usually under $1 on a layer-2 chain. Time: 10 minutes.`;
    default:
      return `Add the social surfaces ${p.name} runs, if any: its points or quests page, governance votes on proposals you have actually read, and its testnet if it keeps one, all from the same wallet. Cost: gas only, a few dollars in total. Time: 20 minutes to set up, minutes a week after.`;
  }
}

function familyRisk(p: Protocol, fam: Family): string {
  switch (fam) {
    case 'lending':
      return `Risk check: liquidation is the main danger — keep the health factor above 1.6, never borrow near the limit, and remember supplied assets can be frozen in a market exploit. Check weekly; if the health factor drifts under 1.4, repay or add collateral the same day.`;
    case 'dex':
      return `Risk check: liquidity positions lose to impermanent loss when prices move, and a young exchange can be exploited — keep the LP small, prefer its deepest pair, and withdraw if its TVL falls by half in a week or the team goes silent.`;
    case 'perps':
      return `Risk check: leverage liquidates — trade at 2-3x at most, size so a full liquidation costs under 5% of the farming budget, and never leave a position unmonitored over a weekend. Funding can turn against a crowded side; if it does, close and wait.`;
    case 'restaking':
      return `Risk check: the stake is locked behind an unbonding period of days to weeks, the receipt can trade below the underlying asset, and restaking adds slashing risk on top of staking. Only stake what you can leave untouched for months.`;
    case 'yield':
      return `Risk check: yield comes from somewhere — read where: lending interest, trading fees or emissions. Stablecoins can depeg and CDP collateral can be liquidated, so size the position to survive a 20% adverse move and check the peg monthly.`;
    case 'bridge':
      return `Risk check: bridges are among the most-hacked contracts in the industry — split larger moves across days, verify the destination address on the bridge's own interface every time, and never bridge to a chain you cannot transact on afterwards.`;
    default:
      return `Risk check: every smart contract can fail or be exploited, and a token is never promised — size the whole farm so losing it would sting but not hurt, and stop at once if ${p.name} is hacked or changes its terms against its users.`;
  }
}

const moneyShort = (v: number): string => {
  if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
  if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(v);
};

export interface FarmCtx {
  odds: number;
  launchValue: number;
  rangeLo: number;
  rangeHi: number;
  catMedianMult: number | null;
  asOf: string;
}

export interface Plan {
  steps: string[];
  kind: string;
  hours: number;
  setupCost: number;
  weeklyCost: number;
}

export function planFor(p: Protocol, deep: boolean, ctx: FarmCtx): Plan {
  const { stake, volume } = sizeTier(p);
  const small = stake.split('-')[0]!;
  const gasInfo = gasNote(p);
  const gas = gasInfo.note;
  const fam = familyOf(p);
  const cat = p.category ?? 'Uncategorized';
  const chainList = p.chains.slice(0, 3).join(', ') || 'its main chain';
  const age = ageDays(p, ctx.asOf);
  const ageText = age === null ? 'with no listing date recorded' : `tracked for ${age.toLocaleString('en-US')} days with no token`;
  const chgText = p.change_7d === null
    ? 'its 7-day TVL change is unreported'
    : `its TVL moved ${p.change_7d >= 0 ? '+' : ''}${p.change_7d.toFixed(1)}% in the last 7 days`;
  const setup = `Open one wallet used only for ${p.name} (${cat}) and fund it on ${chainList} with ${stake} plus gas money — the gas that matters is ${gas}. Cost: the stake itself stays yours; budget about $10-30 for the first month of gas. Time: 20 minutes once.`;
  const core = `Make the first real use of ${p.name}: ${coreAction(p)}. It holds ${moneyShort(p.tvl_usd)} across ${p.chains.length} chain${p.chains.length === 1 ? '' : 's'} and has been ${ageText}; size the activity at ${volume} so it shows above dust, and leave the position open at least a week. Cost: the product's normal fees only. Time: 15 minutes.`;
  const record = `Size by ${p.name}'s own record, not by rumour: its launch record scores ${Math.round(ctx.odds * 100)}%, the fitted launch value is ${moneyShort(ctx.launchValue)} and the model's calibrated P25–P75 range runs ${moneyShort(ctx.rangeLo)} to ${moneyShort(ctx.rangeHi)}${ctx.catMedianMult !== null ? `; its category's tokened peers trade at a median ${'×' + ctx.catMedianMult.toFixed(2)} of TVL` : ''}. Treat the position as an option on that range: stake the tier above, not a multiple of it. Cost: nothing. Time: 5 minutes to re-check monthly.`;
  const rhythm = deep
    ? `Hold a weekly rhythm for at least eight weeks: one or two sessions a week of 10-20 minutes, varying the day, the amount and the asset so the record reads as a person, not a script. ${p.name} is ${ageText} and ${chgText} — a farm on a shrinking record is the first to cut. Cost: a few dollars a week in gas and fees at the sizes above, roughly $30-80 across the eight weeks. Time: as stated, weekly.`
    : `Hold a weekly rhythm for at least six weeks: one or two sessions a week of 10-20 minutes, varying amounts and days so the record reads as a user, not a script. Cost: a few dollars of gas and fees a week at the sizes above. Time: as stated, weekly.`;
  const records = `Keep the receipts: save every transaction hash with a one-line note in a spreadsheet, review the position monthly, and watch ${p.name}'s own channels for token or points news. Withdraw if the protocol is hacked, turns against its users, or a year passes with no token news. Cost: nothing but the spreadsheet. Time: 5 minutes a session.`;
  const steps = deep
    ? [setup, core, familyStepA(p, fam, small, gas), familyStepB(p, fam, small, gas), record, rhythm, familyRisk(p, fam), records]
    : [setup, core, familyStepA(p, fam, small, gas), record, rhythm, `${familyRisk(p, fam)} Keep hashes and a one-line note per session in a spreadsheet as you go.`];
  // Active time, from the figures the steps state: setup 20 min, core
  // 15, family steps ~20 + ~15, the record step 5, the weekly rhythm a
  // quarter-hour a week over the plan's own six or eight weeks.
  const hours = deep
    ? 0.33 + 0.25 + 0.33 + 0.25 + 0.08 + 8 * 0.25 + 0.1 + 0.08
    : 0.33 + 0.25 + 0.33 + 0.08 + 6 * 0.25 + 0.1;
  return { steps, kind: planKind(p), hours: Math.round(hours * 100) / 100, setupCost: setupCostUsd(p), weeklyCost: weeklyCostUsd(p) };
}

export function farmSteps(p: Protocol, deep: boolean, ctx: FarmCtx): string[] {
  return planFor(p, deep, ctx).steps;
}

/* ================= the verdict =================
 * The verdict is money, computed at a stated scenario — the same
 * construction the top of this leaderboard uses. Expected drop =
 * record × drop share × launch value × (deposit ÷ TVL): the share of
 * the launch a deposit of that size would earn if the token comes and
 * the drop share goes to depositors. Net = expected drop − the plan's
 * own fees and gas over the horizon − the T-bill yield the deposit
 * would have earned instead (4% a year). Tiers: net at or above $25 is
 * Farm, any positive net is Thin, the rest Skip. The page recomputes
 * every row when the reader changes the scenario; the values stored
 * per row are at the standard scenario below.
 */

export interface Scenario {
  deposit: number;
  dropShare: number;
  weeks: number;
  tBillApr: number;
}

export const STANDARD_SCENARIO: Scenario = { deposit: 10_000, dropShare: 0.07, weeks: 12, tBillApr: 0.04 };

export interface VerdictMath {
  drop: number;
  fees: number;
  tBill: number;
  net: number;
  perHour: number;
  tier: string;
  breakEvenOdds: number | null;
}

export function scenarioVerdict(odds: number, launchValue: number, tvlUsd: number, plan: { hours: number; setupCost: number; weeklyCost: number }, sc: Scenario): VerdictMath {
  const share = sc.deposit / Math.max(tvlUsd, sc.deposit);
  const drop = odds * sc.dropShare * launchValue * share;
  const fees = plan.setupCost + plan.weeklyCost * sc.weeks;
  const tBill = sc.deposit * sc.tBillApr * (sc.weeks / 52);
  const net = drop - fees - tBill;
  const perHour = plan.hours > 0 ? net / plan.hours : 0;
  const tier = net >= 25 ? 'Farm' : net > 0 ? 'Thin' : 'Skip';
  const denom = sc.dropShare * launchValue * share;
  const breakEvenOdds = denom > 0 ? (fees + tBill) / denom : null;
  return { drop, fees, tBill, net, perHour, tier, breakEvenOdds };
}

/* ================= the board ================= */

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RadarRow extends Row {
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  watchlist: boolean;
  parent_copy: boolean;
  multiple: number;
  components: { label: string; factor: number }[];
  launch_value_usd: number;
  launch_p25: number;
  launch_p75: number;
  launch_p10: number;
  launch_p90: number;
  ev_p25: number;
  ev_p75: number;
  rank_lo: number;
  rank_hi: number;
  odds: number;
  verdict: string;
  net_usd: number;
  net_per_hour: number;
  plan_kind: string;
  plan_steps: number;
  plan_hours: number;
  plan_setup_cost: number;
  plan_weekly_cost: number;
  age_days: number | null;
  category_peers: number;
  twostage_ev_usd: number | null;
  adjusted_ev_usd: number | null;
  downside_factor: number;
  grid_farm: number;
  grid_thin: number;
  grid_skip: number;
}

export interface Comparable {
  name: string;
  mcap_usd: number;
  tvl_usd: number;
  ratio: number;
}

export interface TokenedRow {
  name: string;
  symbol: string | null;
  category: string | null;
  mcap_usd: number;
  tvl_usd: number;
  ratio: number;
}

export interface CategoryLine {
  category: string;
  multiple: number;
  peers: number;
  median_multiple: number;
}

export interface AccountingLine {
  group: string;
  label: string;
  count: number;
}

export interface AsideEntry {
  name: string;
  category: string | null;
  tvl_usd: number;
  group: string;
  reason: string;
}

export interface Radar {
  as_of: string;
  floor_usd: number;
  rows: RadarRow[];
  comparables: Record<string, Comparable[]>;
  category_multiples: CategoryLine[];
  peer_multiples: Record<string, number[]>;
  tokened: TokenedRow[];
  accounting: AccountingLine[];
  aside: AsideEntry[];
  protocol_count: number;
  trading_count: number;
  tokened_count: number;
  pretoken_count: number;
  board_total_usd: number;
  checksum: string;
  scenario: Scenario;
  verdict_counts: { farm: number; thin: number; skip: number };
  verdict_grid: { of: number; farmMajority: number; farmAll: number; skipAll: number };
  fit: FitReport;
}

const BOARD_SIZE = 400;
const DEEP_PLAN_RANK = 50;

export function buildRadar(snapshot: Snapshot): { board: Row[]; radar: Radar } {
  const asOf = snapshot.as_of;
  const { value, record: recordModel, fit, peerSet, evMode, directModel, rankFactor, stackModel } = runFit(snapshot);
  const watch = new Set(snapshot.watchlist);

  // The shipped treatment's peer record drives the peer counts, the
  // comparables and the already-trading table: the page never quotes a
  // peer the shipped model itself did not use.
  const peers = snapshot.protocols.filter((p) => peerSet.has(p.slug));
  const peerCounts = new Map<string, number>();
  const catRatios = new Map<string, number[]>();
  for (const p of peers) {
    peerCounts.set(catKey(p), (peerCounts.get(catKey(p)) ?? 0) + 1);
    const list = catRatios.get(catKey(p)) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    catRatios.set(catKey(p), list);
  }
  const catMedian = new Map<string, number>();
  for (const [k, list] of catRatios) catMedian.set(k, median(list));

  const tokenedNames = new Set(
    snapshot.protocols.filter((p) => !isPreToken(p)).map((p) => p.name.trim().toLowerCase()),
  );

  const q = fit.rangeQ;
  const candidates = snapshot.protocols.filter(isLaunchCandidate);
  const scored = candidates.map((p) => {
    const comps = valueComponents(value, p, asOf);
    const logMult = comps.reduce((s, c) => s + c.log, 0);
    const multiple = clamp(Math.exp(logMult), 0.02, 30);
    const launch = Math.max(1, Math.round(p.tvl_usd * multiple));
    const record = predictRecord(recordModel, p, asOf, snapshot.floor_usd);
    const launchP25 = Math.max(1, Math.round(launch * Math.exp(-q.q75)));
    const launchP75 = Math.round(launch * Math.exp(-q.q25));
    const launchP10 = Math.max(1, Math.round(launch * Math.exp(-q.q90)));
    const launchP90 = Math.round(launch * Math.exp(-q.q10));
    const twoStage = Math.max(1, Math.round(launch * record));
    /* When the direct model ships, the board's expected value is the
     * direct model's own estimate and its receipt is the direct model's
     * components; the two-stage product stays on the row as the
     * cross-check it beat. The launch value and record above still
     * price the money verdict, exactly as the page's scenario math
     * states them. */
    let implied = twoStage;
    let evP25 = Math.max(1, Math.round(launchP25 * record));
    let evP75 = Math.round(launchP75 * record);
    let rowComps = comps;
    let directEv: number | null = null;
    /* v9's ranking test, when it ships: the board's implied value is
     * the downside-adjusted product — the plain product scaled by the
     * row's category P25/P50 residual factor — and the plain product
     * stays on the row as the cross-check (twostage_ev_usd below). */
    if (evMode !== 'direct' && fit.rankTest.shipped) {
      implied = Math.max(1, Math.round(twoStage * (rankFactor.get(p.slug) ?? 1)));
    }
    /* v10's stacked ranking, when it ships: the board's implied
     * value is the meta-learner's own estimate — it read this row's
     * fitted log multiple, record, size and downside factor — and
     * the adjusted product above stays on the row as the
     * cross-check (adjusted_ev_usd below). */
    const adjustedEv = implied;
    if (evMode !== 'direct' && stackModel !== null) {
      const feats = stackFeatures(logMult, record, rankFactor.get(p.slug) ?? 1, p.tvl_usd, value.meanLnTvl);
      implied = Math.max(1, Math.round(Math.exp(predictStack(stackModel, feats))));
    }
    if (evMode === 'direct' && directModel !== null) {
      const dComps = valueComponents(directModel, p, asOf);
      const z = dComps.reduce((s, c) => s + c.log, 0);
      const ev = Math.max(0, p.tvl_usd * Math.exp(z) - 1);
      directEv = Math.max(1, Math.round(ev));
      implied = directEv;
      evP25 = Math.max(1, Math.round(Math.exp(Math.log(ev + 1) + fit.evRangeQ.q25) - 1));
      evP75 = Math.max(1, Math.round(Math.exp(Math.log(ev + 1) + fit.evRangeQ.q75) - 1));
      rowComps = dComps;
    }
    return {
      p, comps: rowComps, multiple, launch, record, implied, directEv, plainEv: twoStage, adjustedEv,
      launchP25, launchP75, launchP10, launchP90,
      evP25, evP75,
    };
  });
  // Rank is on the expected value — launch value × record — as the top
  // of this leaderboard ranks; the launch value stays printed per row.
  scored.sort((a, b) => b.implied - a.implied || b.launch - a.launch || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
  const chosen = scored.slice(0, BOARD_SIZE);
  const chosenSlugs = new Set(chosen.map((c) => c.p.slug));
  for (const slug of snapshot.watchlist) {
    if (!chosenSlugs.has(slug)) {
      const entry = scored.find((c) => c.p.slug === slug);
      if (!entry) continue;
      const at = [...chosen].reverse().findIndex((c) => !watch.has(c.p.slug));
      if (at >= 0) chosen[chosen.length - 1 - at] = entry;
    }
  }
  chosen.sort((a, b) => b.implied - a.implied || b.launch - a.launch || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));

  // Rank range: the ranks a row's own P25–P75 expected-value range
  // spans against every other row's range.
  const rankRange = chosen.map((c) => {
    let above = 0;
    let below = 0;
    for (const o of chosen) {
      if (o === c) continue;
      if (o.evP25 > c.evP75) above++;
      if (o.evP75 < c.evP25) below++;
    }
    return { lo: above + 1, hi: chosen.length - below };
  });

  let farmCount = 0;
  let thinCount = 0;
  let skipCount = 0;
  const rows: RadarRow[] = chosen.map((c, i) => {
    const plan = planFor(c.p, i < DEEP_PLAN_RANK, {
      odds: c.record,
      launchValue: c.launch,
      rangeLo: c.launchP25,
      rangeHi: c.launchP75,
      catMedianMult: catMedian.get(catKey(c.p)) ?? null,
      asOf,
    });
    const vm = scenarioVerdict(c.record, c.launch, c.p.tvl_usd, plan, STANDARD_SCENARIO);
    if (vm.tier === 'Farm') farmCount++;
    else if (vm.tier === 'Thin') thinCount++;
    else skipCount++;
    /* v10's verdict stability: the same verdict recomputed over a
     * 27-scenario grid — deposit $2,500 / $10,000 / $40,000, required
     * return (the T-bill leg) 4% / 7% / 10%, horizon 6 / 12 / 24
     * weeks, the drop share held at the standard 7%. The counts say
     * how much of the verdict is the protocol and how much is the
     * scenario the reader happened to start from. */
    const grid = { farm: 0, thin: 0, skip: 0 };
    for (const dep of [2500, 10000, 40000]) {
      for (const tb of [0.04, 0.07, 0.10]) {
        for (const wk of [6, 12, 24]) {
          const g = scenarioVerdict(c.record, c.launch, c.p.tvl_usd, plan, { deposit: dep, dropShare: STANDARD_SCENARIO.dropShare, weeks: wk, tBillApr: tb });
          if (g.tier === 'Farm') grid.farm++;
          else if (g.tier === 'Thin') grid.thin++;
          else grid.skip++;
        }
      }
    }
    return {
      slug: c.p.slug,
      name: c.p.name,
      rank: i + 1,
      implied_value_usd: c.implied,
      farm_steps: plan.steps,
      category: c.p.category,
      chains: c.p.chains,
      tvl_usd: c.p.tvl_usd,
      change_7d: c.p.change_7d,
      listed_at: c.p.listed_at,
      watchlist: watch.has(c.p.slug),
      parent_copy: tokenedNames.has(c.p.name.trim().toLowerCase()),
      multiple: c.multiple,
      components: c.comps.map((x) => ({ label: x.label, factor: Math.exp(x.log) })),
      launch_value_usd: c.launch,
      launch_p25: c.launchP25,
      launch_p75: c.launchP75,
      launch_p10: c.launchP10,
      launch_p90: c.launchP90,
      ev_p25: c.evP25,
      ev_p75: c.evP75,
      rank_lo: rankRange[i]!.lo,
      rank_hi: rankRange[i]!.hi,
      odds: c.record,
      verdict: vm.tier,
      net_usd: Math.round(vm.net * 100) / 100,
      net_per_hour: Math.round(vm.perHour * 100) / 100,
      plan_kind: plan.kind,
      plan_steps: plan.steps.length,
      plan_hours: plan.hours,
      plan_setup_cost: plan.setupCost,
      plan_weekly_cost: plan.weeklyCost,
      age_days: ageDays(c.p, asOf),
      category_peers: peerCounts.get(catKey(c.p)) ?? 0,
      twostage_ev_usd: c.implied !== c.plainEv ? c.plainEv : null,
      adjusted_ev_usd: c.adjustedEv !== c.implied ? c.adjustedEv : null,
      downside_factor: Math.round((rankFactor.get(c.p.slug) ?? 1) * 1000) / 1000,
      grid_farm: grid.farm,
      grid_thin: grid.thin,
      grid_skip: grid.skip,
    };
  });

  // Comparables: the nearest priced peers by TVL distance inside the
  // row's own category — the peers its price is actually read against.
  const comparables: Record<string, Comparable[]> = {};
  const peersByCat = new Map<string, Protocol[]>();
  for (const p of peers) {
    const key = catKey(p);
    if (!peersByCat.has(key)) peersByCat.set(key, []);
    peersByCat.get(key)!.push(p);
  }
  for (const row of rows) {
    const key = row.category ?? 'Uncategorized';
    if (comparables[key]) continue;
    comparables[key] = (peersByCat.get(key) ?? [])
      .map((p) => ({ p, dist: Math.abs(Math.log(p.tvl_usd) - Math.log(row.tvl_usd)) }))
      .sort((a, b) => a.dist - b.dist || b.p.mcap_usd! - a.p.mcap_usd!)
      .slice(0, 3)
      .map(({ p }) => ({ name: p.name, mcap_usd: p.mcap_usd!, tvl_usd: p.tvl_usd, ratio: p.mcap_usd! / p.tvl_usd }));
  }

  const tokenedRows: TokenedRow[] = peers
    .map((p) => ({
      name: p.name,
      symbol: p.symbol,
      category: p.category,
      mcap_usd: p.mcap_usd!,
      tvl_usd: p.tvl_usd,
      ratio: p.mcap_usd! / p.tvl_usd,
      slug: p.slug,
    }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, 24)
    .map(({ slug: _slug, ...rest }) => rest);

  // The fitted multiple of each category at the reference point (a peer of
  // average size, no growth, no recorded date): the model's category price,
  // comparable across categories, read off the fitted model itself.
  const catLines = new Map<string, CategoryLine>();
  for (const p of peers) {
    const key = catKey(p);
    if (catLines.has(key)) continue;
    const ref: Protocol = { ...p, tvl_usd: Math.exp(value.meanLnTvl), change_7d: 0, listed_at: null, chains: [] };
    const mult = clamp(Math.exp(predictValue(value, ref, asOf)), 0.02, 30);
    catLines.set(key, { category: key, multiple: mult, peers: peerCounts.get(key) ?? 0, median_multiple: catMedian.get(key) ?? 0 });
  }
  const categoryMultiples = [...catLines.values()].sort((a, b) => (a.category < b.category ? -1 : 1));

  // Every priced peer's realized multiple, per category, sorted — the
  // distribution the detail view draws a row's fitted multiple against.
  const peerMultiples: Record<string, number[]> = {};
  for (const [k, list] of catRatios) {
    peerMultiples[k] = [...list].sort((a, b) => a - b).map((x) => Math.round(x * 10000) / 10000);
  }

  /* The accounting: every protocol in the snapshot lands in exactly one
   * group, so the counts sum to the snapshot's size and nothing is
   * silently dropped. Set-aside protocols are listed with the rule that
   * set them aside — the same screen that built the board. */
  const boardSlugs = new Set(rows.map((r) => r.slug));
  const BRIDGE_CATS = new Set(['Bridge', 'Canonical Bridge', 'Cross Chain Bridge']);
  const STAKING_CATS = new Set(['Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
  const accounting: AccountingLine[] = [];
  const aside: AsideEntry[] = [];
  const count = (group: string, label: string): void => {
    const line = accounting.find((a) => a.group === group);
    if (line) line.count++;
    else accounting.push({ group, label, count: 1 });
  };
  for (const p of snapshot.protocols) {
    if (boardSlugs.has(p.slug)) {
      if (watch.has(p.slug)) count('ranked-watchlist', 'Ranked — watchlist');
      else if (p.tvl_usd >= snapshot.floor_usd) count('ranked-offlist', 'Ranked — off-list, above the floor');
      else count('ranked-early', 'Ranked — early, below the floor');
      continue;
    }
    if (!isPreToken(p)) {
      if (peerSet.has(p.slug)) count('token-priced', 'Token trades — priced peer in the record');
      else count('token-nocap', 'Token recorded — no usable cap in the record');
      continue;
    }
    let group = 'aside-other';
    let label = 'Set aside — the launch screen’s other rules';
    let reason = 'It records no token but fails the launch screen on a rule other than the ones above (a versioned name, a wrapped or staked name form, or an exchange name).';
    if (p.category !== null && BRIDGE_CATS.has(p.category)) {
      group = 'aside-bridge';
      label = 'Set aside — bridges';
      reason = 'A bridge carries another chain’s token across; the token it would launch is not the asset it moves, and the house’s watchlist rule leaves bridges out too.';
    } else if (p.category !== null && STAKING_CATS.has(p.category)) {
      group = 'aside-staking';
      label = 'Set aside — staking forms of traded tokens';
      reason = 'A staking or restaking form of a token that already trades: ranking it would rank the traded token a second time.';
    } else if (p.category === 'CEX' || EXCHANGE_PREFIX.some((ex) => p.name === ex || p.name.startsWith(ex + ' '))) {
      group = 'aside-cex';
      label = 'Set aside — exchange custody';
      reason = 'An exchange’s own custody product: there is no protocol to farm and no launch to price.';
    } else if (VERSION_SUFFIX.test(p.name) || WRAPPED_WORD.test(p.name)) {
      group = 'aside-version';
      label = 'Set aside — versioned or wrapped releases';
      reason = 'A versioned, wrapped or staked release of another protocol: the launch, if any, belongs to the parent.';
    }
    count(group, label);
    aside.push({ name: p.name, category: p.category, tvl_usd: p.tvl_usd, group, reason });
  }
  aside.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.name < b.name ? -1 : 1));
  const GROUP_ORDER = ['ranked-watchlist', 'ranked-offlist', 'ranked-early', 'token-priced', 'token-nocap', 'aside-bridge', 'aside-staking', 'aside-cex', 'aside-version', 'aside-other'];
  accounting.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));

  const board: Row[] = rows.map(({ slug, name, rank, implied_value_usd, farm_steps }) => ({
    slug, name, rank, implied_value_usd, farm_steps,
  }));
  const boardTotal = board.reduce((s, r) => s + r.implied_value_usd, 0);
  const checksum = fnv(JSON.stringify({ rows: board })).toString(16).padStart(8, '0');

  const radar: Radar = {
    as_of: asOf,
    floor_usd: snapshot.floor_usd,
    rows,
    comparables,
    category_multiples: categoryMultiples,
    peer_multiples: peerMultiples,
    tokened: tokenedRows,
    accounting,
    aside,
    protocol_count: snapshot.protocols.length,
    trading_count: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    tokened_count: peers.length,
    pretoken_count: candidates.length,
    board_total_usd: boardTotal,
    checksum,
    scenario: STANDARD_SCENARIO,
    verdict_counts: { farm: farmCount, thin: thinCount, skip: skipCount },
    verdict_grid: {
      of: 27,
      farmMajority: rows.filter((r) => r.grid_farm >= 14).length,
      farmAll: rows.filter((r) => r.grid_farm === 27).length,
      skipAll: rows.filter((r) => r.grid_skip === 27).length,
    },
    fit,
  };
  return { board, radar };
}

/** The gate's board rules, checked before anything is written. */
export function boardIssue(board: Row[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (!slugs.has(row.slug)) return `row ${i + 1} names an invented slug ${row.slug}`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (row.rank !== i + 1) return `row ${i + 1} carries rank ${row.rank}`;
    if (!(row.implied_value_usd > 0) || row.implied_value_usd > 100_000_000_000_000) return `row ${i + 1} value out of range`;
    if (row.implied_value_usd > prev) return `value rises at rank ${row.rank}`;
    prev = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `row ${i + 1} farm steps out of range`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${i + 1} has a farm step of ${len} characters`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  }
  return null;
}

export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/* ================= driver ================= */

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

function main(): void {
  const inputArg = arg('input', '/input');
  const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
  if (!existsSync(inputFile)) {
    process.stderr.write(`token radar: no snapshot at ${inputFile}\n`);
    process.exit(2);
  }
  const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

  const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) {
    process.stderr.write(`token radar: the board fails the gate: ${issue}\n`);
    process.exit(1);
  }

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
  writeFileSync(join(out, 'data.js'), dataScript(radar));

  function copyDir(from: string, to: string): string[] {
    if (!existsSync(from)) return [];
    mkdirSync(to, { recursive: true });
    const copied: string[] = [];
    for (const name of readdirSync(from)) {
      if (name.startsWith('.')) continue;
      const path = join(from, name);
      if (!statSync(path).isFile()) continue;
      copyFileSync(path, join(to, name));
      copied.push(name);
    }
    return copied;
  }

  copyDir(join(here, 'dashboard'), join(out, 'dashboard'));
  const shots = copyDir(join(here, 'screenshots'), join(out, 'screenshots'));
  if (shots.length < 3) {
    process.stderr.write(`token radar: screenshots/ holds ${shots.length} images, 3 are required\n`);
    process.exit(1);
  }
  for (const name of shots) {
    if (!IMAGE_NAME.test(name)) {
      process.stderr.write(`token radar: screenshots/${name} has a name the dossier refuses\n`);
      process.exit(1);
    }
  }

  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, {
      text_max_bytes: TEXT_MAX_BYTES,
      screenshots: { max: 4, max_bytes: 524_288 },
      dashboard: { max_files: 400, max_bytes: 4_194_304 },
    }),
  );

  const f = radar.fit;
  process.stdout.write(
    `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} watchlist, ${board.length} rows on the board\n` +
      `token radar: treatment ${f.treatment}, shipped ${f.chosenDesign} (${f.chosenMembers.join(' + ')}), typical miss x${Math.exp(f.chosenPooled.medAbsLogErr).toFixed(2)}, record age as ${f.oddsAgeForm}\n` +
      `token radar: v8 interaction tournament picked ${f.valueV8.design} (worst rho ${f.valueV8.worstRho.toFixed(4)}, worst err ${f.valueV8.worstErr.toFixed(4)}) — ${f.valueV8.shipped ? 'shipped over the v7 benchmark' : 'did not beat the v7 benchmark; benchmark configuration ships'}\n` +
      `token radar: record calibration — ${f.calTest.shipped}; isotonic AUC ${f.calTest.isoAucA.toFixed(4)}/${f.calTest.isoAucB.toFixed(4)} vs raw ${f.calTest.rawAucA.toFixed(4)}/${f.calTest.rawAucB.toFixed(4)}, category offsets AUC ${f.calTest.catAucA.toFixed(4)}/${f.calTest.catAucB.toFixed(4)}\n` +
      `token radar: v9 record tests — category x age-band AUC ${f.calTest.caAucA.toFixed(4)}/${f.calTest.caAucB.toFixed(4)}; recency ${f.recencyTest.shipped ? 'shipped at half-life ' + f.recencyTest.halfLifeDays + 'd' : 'rejected at all three half-lives'}; stump ensemble AUC ${f.boostTest.aucA.toFixed(4)}/${f.boostTest.aucB.toFixed(4)}, walk-forward Brier ${f.boostTest.wfBrier.toFixed(4)} — record ships as: ${f.recordName}\n` +
      `token radar: v9 value tests — ensemble+M worst rho ${f.valueV9.ensWorstRho.toFixed(4)} / worst err ${f.valueV9.ensWorstErr.toFixed(4)} (${f.valueV9.ensShips ? 'passes the no-regression rule' : 'fails it'}); winsorized pair worst rho ${f.valueV9.clipWorstRho.toFixed(4)} / worst err ${f.valueV9.clipWorstErr.toFixed(4)} (${f.valueV9.clipShips ? 'passes' : 'fails'}); shipped: ${f.valueV9.shipped}\n` +
      `token radar: v9 ranking test — top-20 realized capture, plain $${f.rankTest.plainA.toLocaleString('en-US')} / $${f.rankTest.plainB.toLocaleString('en-US')} vs downside-adjusted $${f.rankTest.riskA.toLocaleString('en-US')} / $${f.rankTest.riskB.toLocaleString('en-US')} — ${f.rankTest.shipped ? 'the adjusted ordering ships' : 'the plain product ships'}\n` +
      `token radar: v10 widening test — ${f.wideTest.complete} complete peers, ${f.wideTest.incomplete} priced with no TVL recorded, ${f.wideTest.capMissing} tokened with TVL but no usable cap — ${f.wideTest.incomplete === 0 ? 'the TVL-imputation set is empty (TVL is never missing in this snapshot) and cap imputation would fabricate the target; the complete-peer set ships' : f.wideTest.tried.map((x) => `w=${x.w}: worst rho ${x.worstRho.toFixed(4)} / worst err ${x.worstErr.toFixed(4)} (${x.passes ? 'passes' : 'fails'})`).join('; ') + (f.wideTest.shipped ? ` — the widened set ships at w=${f.wideTest.weight}` : ' — the complete-peer set ships')}\n` +
      `token radar: v10 stacking test — shipped construction worst rho ${Math.min(f.stackTest.baseRhoA, f.stackTest.baseRhoB).toFixed(4)} / worst err ${Math.max(f.stackTest.baseErrA, f.stackTest.baseErrB).toFixed(4)}, capture $${f.stackTest.capBaseA.toLocaleString('en-US')} / $${f.stackTest.capBaseB.toLocaleString('en-US')} vs stacked worst rho ${Math.min(f.stackTest.stackRhoA, f.stackTest.stackRhoB).toFixed(4)} / worst err ${Math.max(f.stackTest.stackErrA, f.stackTest.stackErrB).toFixed(4)}, capture $${f.stackTest.capStA.toLocaleString('en-US')} / $${f.stackTest.capStB.toLocaleString('en-US')} — ${f.stackTest.shipped ? 'the stacked ranking ships' : 'the shipped product ships'}\n` +
      `token radar: direct-EV test on ${f.evTest.n} protocols — two-stage worst rho ${Math.min(f.evTest.twoRhoA, f.evTest.twoRhoB).toFixed(4)} / worst err ${Math.max(f.evTest.twoErrA, f.evTest.twoErrB).toFixed(4)} vs direct worst rho ${Math.min(f.evTest.dirRhoA, f.evTest.dirRhoB).toFixed(4)} / worst err ${Math.max(f.evTest.dirErrA, f.evTest.dirErrB).toFixed(4)} — ${f.evTest.shipped ? 'direct model ships' : 'two-stage construction ships'}\n` +
      `token radar: leave-one-out miss x${f.loo.shipMiss.toFixed(2)} vs flat x${f.loo.flatMiss.toFixed(2)}; walk-forward miss x${f.walkForward.shipMiss.toFixed(2)} vs flat x${f.walkForward.flatMiss.toFixed(2)}; record Brier walk-forward ${f.oddsBrier.walkForward.toFixed(3)} vs base ${f.oddsBrier.walkForwardBase.toFixed(3)}\n` +
      `token radar: ranges cover ${(f.rangeCover.in2575 * 100).toFixed(0)}% in P25-P75 (stated 50) and ${(f.rangeCover.in1090 * 100).toFixed(0)}% in P10-P90 (stated 80); placebo ${f.placebo.every((p) => p.rejected) ? 'rejected on both designs' : 'NOT fully rejected'}\n` +
      `token radar: verdicts at the standard scenario — Farm ${radar.verdict_counts.farm}, Thin ${radar.verdict_counts.thin}, Skip ${radar.verdict_counts.skip}; checksum ${radar.checksum}\n` +
      `token radar: verdict stability over the 27-scenario grid — Farm in a majority on ${radar.verdict_grid.farmMajority} rows, Farm in all 27 on ${radar.verdict_grid.farmAll}, Skip in all 27 on ${radar.verdict_grid.skipAll}\n` +
      `token radar: wrote board.json, data.js, dashboard/, screenshots/ (${shots.length}) and dossier.json under ${out}\n`,
  );
}

main();
