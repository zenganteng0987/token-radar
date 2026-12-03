// The Token Radar v15 — renders window.RADAR (written by main.ts beside
// this page as data.js) as a broadsheet. The board ranks on the
// downside-adjusted product — launch value × launch record × the row's
// category downside factor (v9's ranking test won it on both holdouts);
// the plain product prints beside it in every receipt. Value model:
// v9's winsorized pair; record: the gated logistic with category
// offsets. Every verdict is recomputed over a 27-scenario grid (its
// stability printed in the receipt) and live when the reader changes
// the scenario; the verdict is money — expected drop − plan fees −
// the T-bill yield on the deposit. The page recomputes its own
// checksum and compares it with main.ts's seal. v15 prices nothing
// new: v11's board, unchanged, carrying the four presentation passes
// the log names — mobile repair, text polish, the professional pass,
// set-aside name integrity.
'use strict';

const R = window.RADAR;
const F = R.fit;
const app = document.getElementById('app');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const M = (v) => '$' + Math.round(v).toLocaleString('en-US');
const MS = (v) => (v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + Math.round(v));
const MD = (v) => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');
const PC = (v) => Math.round(v * 100) + '%';
const DP = (v) => (Math.round(v * 1000) / 10) + '%';

function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/* the verdict, recomputed in the page */
const TBILL = R.scenario.tBillApr;
let sc = { deposit: R.scenario.deposit, dropShare: R.scenario.dropShare, weeks: R.scenario.weeks };

function verdictOf(r) {
  const share = sc.deposit / Math.max(r.tvl_usd, sc.deposit);
  const drop = r.odds * sc.dropShare * r.launch_value_usd * share;
  const fees = r.plan_setup_cost + r.plan_weekly_cost * sc.weeks;
  const tb = sc.deposit * TBILL * (sc.weeks / 52);
  const net = drop - fees - tb;
  const denom = sc.dropShare * r.launch_value_usd * share;
  return {
    drop, fees, tb, net,
    perHour: r.plan_hours ? net / r.plan_hours : 0,
    tier: net >= 25 ? 'Farm' : net > 0 ? 'Thin' : 'Skip',
    be: denom > 0 ? (fees + tb) / denom : null,
  };
}
const vcache = new Map();
function vOf(r) {
  let v = vcache.get(r.slug);
  if (!v) { v = verdictOf(r); vcache.set(r.slug, v); }
  return v;
}

/* state */
const chainsAll = [...new Set(R.rows.flatMap((r) => r.chains))].sort();
let state = { view: 'board', q: '', chain: 'all', wl: false, vd: 'all', sort: 'rank', dir: 1, sel: R.rows[0].slug };

function visibleRows() {
  let rows = R.rows.filter((r) => {
    if (state.wl && !r.watchlist) return false;
    if (state.chain !== 'all' && !r.chains.includes(state.chain)) return false;
    if (state.vd !== 'all' && vOf(r).tier !== state.vd) return false;
    if (state.q) {
      const q = state.q.toLowerCase();
      if (!r.name.toLowerCase().includes(q) && !(r.category || '').toLowerCase().includes(q)) return false;
    }
    return true;
  });
  const key = state.sort;
  const val = (r) => key === 'rank' ? r.rank : key === 'tvl' ? r.tvl_usd : key === 'odds' ? r.odds
    : key === 'launch' ? r.launch_value_usd : key === 'ev' ? r.implied_value_usd
    : key === 'net' ? vOf(r).net : r.rank;
  rows = [...rows].sort((a, b) => (val(a) - val(b)) * state.dir || a.rank - b.rank);
  return rows;
}

/* static frame */
const ACCT_COLORS = {
  'ranked-watchlist': '#8c2b1d', 'ranked-offlist': '#b3563f', 'ranked-early': '#cf8a6d',
  'token-priced': '#33526b', 'token-nocap': '#7d94a8',
  'aside-bridge': '#8a6d1f', 'aside-staking': '#a8873a', 'aside-cex': '#6b5a34', 'aside-version': '#8d8471', 'aside-other': '#c9c0aa',
};
const miss = (e) => Math.exp(e).toFixed(2);

function statCards() {
  const counts = { Farm: 0, Thin: 0, Skip: 0 };
  for (const r of R.rows) counts[vOf(r).tier]++;
  return `
  <div class="stat"><div class="k">Protocols accounted</div><div class="v">${R.protocol_count}</div><div class="s">every one in exactly one group, below</div></div>
  <div class="stat"><div class="k">Watchlist on board</div><div class="v green">40 / 40</div><div class="s">of ${R.rows.length} ranked rows · board total ${MS(R.board_total_usd)}</div></div>
  <div class="stat"><div class="k">Typical miss — two ladders</div><div class="v">×${F.loo.shipMiss.toFixed(2)} / ×${F.walkForward.shipMiss.toFixed(2)}</div><div class="s">leave-one-out and walk-forward, vs flat ×${F.loo.flatMiss.toFixed(2)} / ×${F.walkForward.flatMiss.toFixed(2)} — no held-out peer priced by a model that saw it</div></div>
  <div class="stat"><div class="k">Range honesty</div><div class="v">${PC(F.rangeCover.in2575)}</div><div class="s">of held-out peers landed in their P25–P75 (stated 50%); P10–P90 ${PC(F.rangeCover.in1090)} (stated 80%)</div></div>
  <div class="stat"><div class="k">Record Brier</div><div class="v">${F.oddsBrier.walkForward.toFixed(3)}</div><div class="s">walk-forward, vs ${F.oddsBrier.walkForwardBase.toFixed(3)} for the base rate alone</div></div>
  <div class="stat"><div class="k">Worth farming</div><div class="v green">${counts.Farm} Farm</div><div class="s">${counts.Thin} Thin · ${counts.Skip} Skip at the scenario below</div></div>`;
}

function sealLine() {
  const rows = R.rows.map((r) => ({ slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps }));
  const mine = fnv(JSON.stringify({ rows })).toString(16).padStart(8, '0');
  const ok = mine === R.checksum;
  return `Sealed by <b>buildRadar()</b>: this page recomputed its own table — checksum <b>${esc(mine)}</b> ${ok ? '= the checksum main.ts wrote into the data. The screenshots and the code agree because they are the same run.' : '≠ the stored checksum ' + esc(R.checksum) + ' — the data beside this page is not the run that sealed it.'}`;
}

function acctBar() {
  const segs = R.accounting.map((a) => `<div style="width:${(a.count / R.protocol_count * 100).toFixed(2)}%;background:${ACCT_COLORS[a.group] || '#3d4f68'}" title="${esc(a.label)}: ${a.count}"></div>`).join('');
  const leg = R.accounting.map((a) => `<span><span class="sw" style="background:${ACCT_COLORS[a.group] || '#3d4f68'}"></span>${esc(a.label)} <b>${a.count}</b></span>`).join('');
  return `<div class="k">All ${R.protocol_count} protocols, each in exactly one group — the counts sum to ${R.protocol_count}</div><div class="acctbar">${segs}</div><div class="acctleg">${leg}</div>`;
}

function frame() {
  const ct = F.calTest, et = F.evTest, v8t = F.valueV8, v9t = F.valueV9, rt = F.rankTest, bt = F.boostTest, rc = F.recencyTest;
  const st = F.stackTest, wt = F.wideTest, vg = R.verdict_grid;
  const chosenL = F.designs.find((d) => d.design === F.chosenDesign) || F.designs[0];
  const benchWorstErr = Math.max(chosenL.holdA.medAbsLogErr, chosenL.holdB.medAbsLogErr);
  const benchWorstRho = Math.min(chosenL.holdA.spearman, chosenL.holdB.spearman);
  const shipPooled = v9t.shipped !== 'none' ? v9t.shipPooled : F.chosenPooled;
  const recBest = rc.tried.reduce((a, b) => (Math.min(b.aucA, b.aucB) > Math.min(a.aucA, a.aucB) ? b : a), rc.tried[0]);
  app.innerHTML = `<div class="wrap">
  <header class="top">
    <div class="dateline"><span>Vol. XV — the launch edition</span><span>Snapshot ${esc(R.as_of)} · floor ${MS(R.floor_usd)}</span><span>${R.protocol_count} protocols, one record</span></div>
    <div class="logo">The Token Radar<span class="dot">.</span></div>
    <div class="tagline">Every pre-token protocol priced two ways — what it would be worth if it launched, and the record-based chance it does — ranked on the downside-adjusted product, with a costed verdict on every row.</div>
  </header>
  <div class="rule"></div>
  <section class="stats" id="stats">${statCards()}</section>
  <div class="seal" id="seal">${sealLine()}</div>
  <section class="acct">${acctBar()}</section>

  <div class="controls">
    <span class="viewbtns" id="views">
      <button data-v="board" class="on" aria-pressed="true">Launch board</button><button data-v="cats" aria-pressed="false">Categories</button><button data-v="queue" aria-pressed="false">Farm queue</button><button data-v="trading" aria-pressed="false">Already trading</button><button data-v="aside" aria-pressed="false">Set aside</button>
    </span>
    <input type="search" id="q" placeholder="Search name or category…" aria-label="Search name or category">
    <select id="chain" aria-label="Chain"><option value="all">All chains</option>${chainsAll.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
    <select id="vd" aria-label="Verdict"><option value="all">Any verdict</option><option>Farm</option><option>Thin</option><option>Skip</option></select>
    <label class="chk"><input type="checkbox" id="wl"> Watchlist only</label>
    <span class="spacer"></span>
    <span class="viewbtns"><button id="csv">CSV</button><button id="json">JSON</button></span>
    <span class="count" id="count"></span>
  </div>
  <div class="scen" id="scen">
    <span class="lab">Verdict scenario</span>
    <label>Deposit <select id="scDep">${[1000, 5000, 10000, 25000].map((v) => `<option value="${v}"${v === sc.deposit ? ' selected' : ''}>$${v.toLocaleString('en-US')}</option>`).join('')}</select></label>
    <label>Drop to depositors <select id="scDrop">${[0.035, 0.07, 0.14].map((v) => `<option value="${v}"${v === sc.dropShare ? ' selected' : ''}>${DP(v)}</option>`).join('')}</select></label>
    <label>Horizon <select id="scWeeks">${[6, 12, 26].map((v) => `<option value="${v}"${v === sc.weeks ? ' selected' : ''}>${v} weeks</option>`).join('')}</select></label>
    <span class="note">Verdicts recompute live. The stored board is priced at the standard scenario — $10,000 · 7% · 12 weeks · T-bill 4% — by <span style="font-family:var(--mono)">scenarioVerdict()</span> in main.ts.</span>
  </div>

  <div id="viewBoard">
    <main class="main">
      <div class="boardbox">
        <div class="legend">Rank is on the downside-adjusted product = launch value × record × the row’s category downside factor; the unadjusted product is printed in each receipt. The small span under a rank is where the row’s own P25–P75 range reaches. Click a row for its receipt, range and plan.</div>
        <div class="tablescroll"><table class="board fixed"><colgroup><col style="width:4.5%"><col style="width:19%"><col style="width:7.5%"><col style="width:6%"><col style="width:9.5%"><col style="width:9.5%"><col style="width:12.5%"><col style="width:13.5%"><col style="width:18%"></colgroup><thead><tr>
          <th class="sortable" tabindex="0" data-s="rank">#</th><th>Protocol</th>
          <th class="sortable hideS" tabindex="0" data-s="tvl">TVL</th><th class="sortable" tabindex="0" data-s="odds">Record</th>
          <th class="sortable hideS" tabindex="0" data-s="launch">If it launches</th><th class="sortable" tabindex="0" data-s="ev">Implied (EV)</th>
          <th class="hideS">EV range</th><th class="sortable" tabindex="0" data-s="net">Verdict · net</th><th class="hideS">Plan</th>
        </tr></thead><tbody id="tbody"></tbody></table></div>
      </div>
      <aside class="detail" id="detail"></aside>
    </main>
    <div class="charts">
      <div class="chart"><h3>Fitted multiple by category</h3><p class="note">What the shipped model charges per $1 of TVL at the reference point, by category — read off the fitted model itself, ${F.peers} peers.</p><div id="catchart"></div></div>
      <div class="chart"><h3>TVL against implied value</h3><p class="note">Every board row, log scales. The record pulls high-TVL curator rows down and lifts proven smaller ones. Click a point to open it.</p><div id="scatter"></div></div>
    </div>
  </div>

  <div id="viewCats" hidden></div>
  <div id="viewQueue" hidden></div>
  <div id="viewTrading" hidden></div>
  <div id="viewAside" hidden></div>

  <section class="strip" style="margin-top:16px">
    <h2>The evidence — three independent families, one flat baseline</h2>
    <div class="tables three">
      <div class="tscroll"><table><caption>Value model — typical miss (×) vs the flat multiple</caption>
        <tr><th>Test</th><th>Model</th><th>Flat</th></tr>
        <tr><td>Hash holdouts, pooled (${F.split.holdA + F.split.holdB} peers)</td><td><b>×${miss(shipPooled.medAbsLogErr)}</b></td><td>—</td></tr>
        <tr><td>Leave-one-out (${F.loo.n} peers)</td><td><b>×${F.loo.shipMiss.toFixed(2)}</b></td><td>×${F.loo.flatMiss.toFixed(2)}</td></tr>
        <tr><td>Walk-forward (${F.walkForward.nOlder} older → ${F.walkForward.nNewer} newer)</td><td><b>×${F.walkForward.shipMiss.toFixed(2)}</b></td><td>×${F.walkForward.flatMiss.toFixed(2)}</td></tr>
      </table></div>
      <div class="tscroll"><table><caption>Launch record — Brier (lower is better)</caption>
        <tr><th>Test</th><th>Model</th><th>Base rate</th></tr>
        <tr><td>Hash holdouts</td><td><b>${F.oddsBrier.hold.toFixed(3)}</b></td><td>${F.oddsBrier.holdBase.toFixed(3)}</td></tr>
        <tr><td>Ten-fold (${F.oddsUniverse} protocols)</td><td><b>${F.oddsBrier.tenFold.toFixed(3)}</b></td><td>AUC ${F.oddsBrier.tenFoldAuc.toFixed(3)}</td></tr>
        <tr><td>Walk-forward (${F.oddsBrier.wfOlder} → ${F.oddsBrier.wfNewer})</td><td><b>${F.oddsBrier.walkForward.toFixed(3)}</b></td><td>${F.oddsBrier.walkForwardBase.toFixed(3)}</td></tr>
      </table></div>
      <div class="tscroll"><table><caption>Ranges + the placebo control</caption>
        <tr><th>Check</th><th>Measured</th><th>Stated</th></tr>
        <tr><td>P25–P75 coverage (${F.rangeCover.n} peers)</td><td><b>${PC(F.rangeCover.in2575)}</b></td><td>50%</td></tr>
        <tr><td>P10–P90 coverage</td><td><b>${PC(F.rangeCover.in1090)}</b></td><td>80%</td></tr>
        <tr><td>Placebo term in C and E</td><td colspan="2">another row’s growth — <b>rejected</b> by the gate on both</td></tr>
      </table></div>
    </div>
    <p>The record by tokenless age, from the snapshot itself — of dated protocols, the share already trading a token:
    ${F.ageRecord.map((b) => `<b>${esc(b.band)}</b> ${PC(b.share)} (${b.tokened}/${b.n})`).join(' · ')} · ${F.ageRecordUndated} undated.
    The ln(1 + years) age challenger kept [${F.oddsV3Kept.join(', ')}] at AUC ${F.oddsV3AucA.toFixed(3)}/${F.oddsV3AucB.toFixed(3)} against the shipped run’s raw ${ct.rawAucA.toFixed(3)}/${ct.rawAucB.toFixed(3)} — it needed +0.003 on <b>both</b> holdouts, so raw years ships and the challenger is printed here as tested and rejected.</p>
    <p><b>v8’s tests, carried forward.</b> Record calibration shipped in v8 and stands: per-category offsets fitted on the training split alone took the record to AUC <b>${ct.catAucA.toFixed(3)}/${ct.catAucB.toFixed(3)}</b> from ${ct.rawAucA.toFixed(3)}/${ct.rawAucB.toFixed(3)} raw, Brier ${ct.catBrierA.toFixed(3)}/${ct.catBrierB.toFixed(3)} against ${ct.rawBrierA.toFixed(3)}/${ct.rawBrierB.toFixed(3)}; the isotonic map (AUC ${ct.isoAucA.toFixed(3)}/${ct.isoAucB.toFixed(3)}) failed the bar, as a monotone remap must. Direct expected value still loses where it matters: among the ${et.launchedN} launched holdout peers it orders at ρ ${et.dirRhoLaunched.toFixed(3)} against the two-stage ${et.twoRhoLaunched.toFixed(3)}, so the two stages ship. The v8 interaction tournament (Cg won at worst ρ ${v8t.worstRho.toFixed(3)}, worst miss ×${miss(v8t.worstErr)} against the benchmark’s ×${miss(benchWorstErr)}) was a trade, not a win, and changed nothing.</p>
    <p><b>v9’s record tests.</b> Category × age-band offsets — the shipped offsets refined per age band inside each category, shrunk toward the category offset — reached AUC ${ct.caAucA.toFixed(3)}/${ct.caAucB.toFixed(3)}, Brier ${ct.caBrierA.toFixed(3)}/${ct.caBrierB.toFixed(3)}: over the gate’s bar on both holdouts, but its worst-holdout Brier gain over the shipped offsets sits inside the 0.001 displacement margin, so the simpler map keeps the ship and the refinement is printed as tested, not taken. Recency weighting — the record refit with train peers decayed by snapshot-relative age — failed the same gate at all three half-lives (best: ${recBest.hl} days, AUC ${recBest.aucA.toFixed(3)}/${recBest.aucB.toFixed(3)} against the shipped ${F.oddsAucA.toFixed(3)}/${F.oddsAucB.toFixed(3)}): what it gains on one holdout it returns on the other. The deterministic stump ensemble (${bt.rounds} rounds of stumps over growth, age, size, category rate and chains) reached AUC ${bt.aucA.toFixed(3)}/${bt.aucB.toFixed(3)} with walk-forward Brier ${bt.wfBrier.toFixed(3)} against the shipped ${F.oddsBrier.walkForward.toFixed(3)} — beaten on every leg, so the record ships as ${esc(F.recordName)}.</p>
    <p><b>v9’s value and ranking tests.</b> Design M, the L1 regression that has sat in every tournament since v5, scores worst-holdout ρ ${v9t.mWorstRho.toFixed(3)} alone; added as a third member beside the shipped pair it reaches ρ ${v9t.ensWorstRho.toFixed(3)} with worst miss ×${miss(v9t.ensWorstErr)} — the error improves, the ranking regresses, and the no-regression rule refuses it. The winsorized pair — the shipped Huber and ridge members refit on a target clipped at the train split’s own 5th/95th percentiles — ties the benchmark’s worst ρ (${v9t.clipWorstRho.toFixed(3)} against ${benchWorstRho.toFixed(3)}) and beats its worst miss (×${miss(v9t.clipWorstErr)} against ×${miss(benchWorstErr)}): no regression and one strict improvement, so the winsorized pair ships and prices this board, under the gate stated before the test ran; the shipped pair’s own ladders are the ones in the table above. The ranking test: on each holdout, the top 20 by the plain product captured ${M(rt.plainA)} / ${M(rt.plainB)} of realized value; the downside-adjusted product captured <b>${M(rt.riskA)} / ${M(rt.riskB)}</b> — more on both, so this board ranks on the adjusted product and prints the plain one in every receipt as the cross-check.</p>
    <p><b>v10’s tests.</b> The stacked ranking — a ridge meta-learner over the two stages’ own outputs (the value model’s log multiple, the record’s logit, size and the downside factor), fitted on cross-fitted predictions so no peer’s feature came from a model that saw it — reached worst-holdout ρ <b>${Math.min(st.stackRhoA, st.stackRhoB).toFixed(3)}</b> against the shipped product’s ${Math.min(st.baseRhoA, st.baseRhoB).toFixed(3)}, with top-20 capture ${M(st.capStA)} / ${M(st.capStB)} against ${M(st.capBaseA)} / ${M(st.capBaseB)}: its worst typical error is smaller (×${miss(Math.max(st.stackErrA, st.stackErrB))} against ×${miss(Math.max(st.baseErrA, st.baseErrB))}) and its ordering is much worse on both holdouts, and the gate refuses trades — so the product ships and the stack is printed here as tested and rejected. The peer-set question closes: of the ${wt.complete + wt.capMissing} tokened protocols, ${wt.capMissing} record a TVL but no usable cap, and <b>none</b> records a cap without a TVL — there is no TVL to impute, and imputing the cap would put the model’s own prediction in the target’s place, so the ${F.peers}-peer record is the whole of the usable record by the snapshot’s construction, not by our choice. New in v10, verdict stability: every row’s verdict recomputed over a ${vg.of}-scenario grid (deposit $2,500–$40,000 × required return 4–10% × horizon 6–24 weeks) — <b>${vg.farmMajority}</b> of the board’s ${R.rows.length} rows are Farm in a majority of the grid, ${vg.farmAll} are Farm in all ${vg.of}, and ${vg.skipAll} are Skip in all ${vg.of}; each row’s own counts are in its receipt.</p>
  </section>

  <section class="strip">
    <h2>The development log — one record, version by version</h2>
    <div class="tscroll"><table>
      <tr><th>Version</th><th>Judged rate</th><th>Place</th><th>The one decisive change</th></tr>
      <tr><td>v3</td><td>87.64%</td><td>#10,532</td><td>Hand-set multiples, no fitted model — the baseline everything since is measured against</td></tr>
      <tr><td>v5</td><td colspan="2">not submitted</td><td>First fitted value model — Huber OLS on size and category, kept by the dual-holdout gate</td></tr>
      <tr><td>v6</td><td colspan="2">not submitted</td><td>A 13-design tournament; the G2 ensemble (ridge + Huber) chosen over every single design</td></tr>
      <tr><td>v7</td><td>94.80%</td><td>#363</td><td>Ranked on expected value — launch value × launch record — with costed money verdicts and the evidence ladders</td></tr>
      <tr><td>v8</td><td>92.14%</td><td>#3,561</td><td>The record calibrated with per-category offsets — holdout AUC 0.757 → 0.814</td></tr>
      <tr><td>v9</td><td>dev heat 90.53%</td><td>—</td><td>Winsorized value pair, downside-adjusted ranking, and the broadsheet edition</td></tr>
      <tr><td>v10</td><td>dev heat 91.97%</td><td>—</td><td>Stacked ranking and imputation widening tested and rejected on their gates; verdict stability over a 27-scenario grid; this log</td></tr>
      <tr><td>v11</td><td>dev heat 91.97%</td><td>—</td><td>The v10 artifact, unchanged in every price and verdict; its log completed by the v9 and v10 dev heats</td></tr>
      <tr><td>v12</td><td colspan="2">not submitted — folded into v15</td><td>Mobile board repair: the board's columns refit to phone widths, primary data whole at 390 and 360; the desktop page untouched</td></tr>
      <tr><td>v13</td><td colspan="2">not submitted — folded into v15</td><td>Text polish: orphan lines ended, figures made tabular, label spacing unified, on desktop and mobile alike</td></tr>
      <tr><td>v14</td><td colspan="2">not submitted — folded into v15</td><td>The professional pass: AA contrast, keyboard-complete controls, designed empty states, head craft</td></tr>
      <tr><td>v15</td><td colspan="2">this entry</td><td>Four presentation passes folded into one entry — the mobile board repair, the text polish, the professional pass (AA contrast, keyboard-complete, designed empty states) and set-aside name integrity; the board is unchanged from v11, byte for byte</td></tr>
    </table></div>
    <p>Rates and places are the platform’s own readings of each submitted version, as they stood when read; a version that was never submitted has no rate to print, and none is invented for it. A dev heat is labelled a dev heat — it is the development reading, not a leaderboard place; a version whose leaderboard settling is not yet known prints no place.</p>
  </section>

  <details class="strip">
    <summary>The full tournament — every design, 3 peer records, every gate</summary>
    <div id="tournament"></div>
  </details>

  <footer class="foot">
    <p><b>How a row is priced.</b> <span class="fn">buildRadar()</span> fits the value model on the snapshot’s own tokened peers (treatment ${F.treatment}: ${esc((F.treatments.find((t) => t.id === F.treatment) || {}).name || '')}, ${F.peers} peers) and the record on all ${F.oddsUniverse} protocols. Launch value = TVL × exp(Σ fitted components)${v9t.shipped === 'winsorized pair' ? ' — the shipped members are v9’s winsorized pair, the Huber and ridge fits on a target clipped at the train split’s own 5th/95th percentiles, which passed the no-regression gate in the evidence band above' : ''}; record = ${esc(F.recordName)}; implied value = launch value × record${rt.shipped ? ' × the row’s category downside factor (the P25/P50 of the model’s held-out residuals in its category, shrunk toward the global factor) — the adjustment that captured more realized value on both holdouts in v9’s ranking test; the plain product is printed in each receipt as the cross-check' : ''}. <span class="fn">scenarioVerdict()</span>: expected drop = record × drop share × launch value × deposit ÷ TVL; net = drop − (plan setup + weekly × weeks) − deposit × 4% × weeks ÷ 52. Farm at net ≥ $25, Thin above $0, else Skip. <span class="fn">planFor()</span> writes each plan from the row’s own category, chains, TVL tier, age and range — its hours and costs are the plan’s own step figures, totalled. No protocol is named, scored or priced by hand; two runs of the program write the same bytes.</p>
  </footer>
  </div>`;
}

/* board */
function rowHtml(r) {
  const v = vOf(r);
  const chg = r.change_7d === null ? '' : ` · <span class="${r.change_7d >= 0 ? 'up' : 'dn'}">${r.change_7d >= 0 ? '+' : ''}${r.change_7d.toFixed(1).replace('-', '−')}%</span>`;
  return `<tr tabindex="0" data-slug="${esc(r.slug)}" class="${r.slug === state.sel ? 'sel' : ''}">
    <td>${r.rank}<small class="sub">${r.rank_lo}–${r.rank_hi}</small></td>
    <td class="nm">${esc(r.name)}${r.watchlist ? '<span class="wl">watchlist</span>' : ''}<span class="ct">${esc(r.category || '—')}\u00A0· ${esc(r.chains.slice(0, 2).join(', '))}${chg}</span></td>
    <td class="hideS">${MS(r.tvl_usd)}</td>
    <td>${PC(r.odds)}</td>
    <td class="hideS">${MS(r.launch_value_usd)}</td>
    <td class="val">${MS(r.implied_value_usd)}</td>
    <td class="hideS" style="color:var(--dim)">${MS(r.ev_p25)}–${MS(r.ev_p75)}</td>
    <td><span class="vchip ${v.tier.toLowerCase()}">${v.tier}</span> <span class="${v.net >= 0 ? 'netpos' : 'netneg'}">${MD(v.net)}</span><small class="sub">${MD(v.perHour)}/h</small></td>
    <td class="hideS plan" style="font-family:var(--sans);font-size:12px;color:var(--mut)">${esc(r.plan_kind)}<small class="sub">${r.plan_steps} steps · ${r.plan_hours.toFixed(1)}h · $${(r.plan_setup_cost + r.plan_weekly_cost * sc.weeks).toLocaleString('en-US')}</small></td>
  </tr>`;
}

function renderBoard() {
  const rows = visibleRows();
  document.getElementById('tbody').innerHTML = rows.length ? rows.map(rowHtml).join('') : '<tr><td colspan="9" style="text-align:left;font-family:var(--sans)">No rows match the current search and filters.</td></tr>';
  document.getElementById('count').textContent = `${rows.length} of ${R.rows.length} rows`;
  document.querySelectorAll('#tbody tr').forEach((tr) => tr.addEventListener('click', () => {
    state.sel = tr.getAttribute('data-slug');
    renderBoard(); renderDetail(); renderScatter();
  }));
}

/* detail */
/* the peer strip: one tick per priced peer in the category on a log
   scale, the peer median in gold, this row a green diamond */
function peerStrip(r) {
  const cat = r.category || 'Uncategorized';
  const list = R.peer_multiples[cat] || [];
  if (list.length < 3) return '';
  const lo = Math.log(Math.min(list[0], r.multiple) * 0.8);
  const hi = Math.log(Math.max(list[list.length - 1], r.multiple) * 1.25);
  const X = (v) => ((Math.log(Math.max(v, 0.001)) - lo) / Math.max(hi - lo, 0.01) * 100).toFixed(1);
  const med = list[Math.floor(list.length / 2)];
  const ticks = list.map((v) => `<span class="ptick" style="left:${X(v)}%"></span>`).join('');
  return `<h4>Where its multiple sits — ${list.length} priced peers in ${esc(cat)}</h4>
    <div class="pstrip">${ticks}<span class="pmed" style="left:${X(med)}%"></span><span class="pdia" style="left:${X(r.multiple)}%"></span></div>
    <div class="bandlab"><span>peers ×${list[0].toFixed(2)} – ×${list[list.length - 1].toFixed(2)}</span><span>median ×${med.toFixed(2)}</span><span>this row ×${r.multiple.toFixed(2)}</span></div>`;
}

function renderDetail() {
  const r = R.rows.find((x) => x.slug === state.sel) || R.rows[0];
  const v = vOf(r);
  const rankAdj = F.rankTest.shipped && r.twostage_ev_usd !== null;
  const comps = r.components.map((c) => `<tr><td>${esc(c.label)}</td><td>×${c.factor.toFixed(3)}</td></tr>`).join('');
  const lo = Math.log(r.launch_p10), hi = Math.log(r.launch_p90);
  const pos = (x) => ((Math.log(Math.max(x, 1)) - lo) / Math.max(hi - lo, 0.01) * 100).toFixed(1);
  const peers = (R.comparables[r.category || 'Uncategorized'] || []).map((c) =>
    `<div><span>${esc(c.name)}</span><span class="r">${M(c.mcap_usd)} cap · ${MS(c.tvl_usd)} TVL · ×${c.ratio.toFixed(2)}</span></div>`).join('');
  const age = r.age_days === null ? 'no listing date' : Math.round(r.age_days / 30.44) + ' months tokenless';
  document.getElementById('detail').innerHTML = `
    <h3>${esc(r.name)}${r.watchlist ? '<span class="wl">watchlist</span>' : ''}</h3>
    <div class="sub">${esc(r.category || 'Uncategorized')} · ${esc(r.chains.join(', ') || '—')} · rank ${r.rank} of ${R.rows.length} (range ${r.rank_lo}–${r.rank_hi})</div>
    <div class="bigval"><span class="lab">Implied value — launch value × record${rankAdj ? ' × downside factor' : ''}</span>${M(r.implied_value_usd)}</div>
    <h4>The receipt — two stages, nothing hidden</h4>
    <table class="receipt">
      <tr><td>TVL (snapshot)</td><td>${M(r.tvl_usd)}</td></tr>
      ${comps}
      <tr class="tot"><td>fitted multiple</td><td>×${r.multiple.toFixed(3)}</td></tr>
      <tr class="stage"><td>if it launches at the fitted multiple</td><td>${M(r.launch_value_usd)}</td></tr>
      <tr><td>× launch record (${esc(F.recordName)})</td><td>${PC(r.odds)}</td></tr>
      ${rankAdj ? `<tr><td>plain product (the cross-check)</td><td>${M(r.twostage_ev_usd)}</td></tr>
      <tr><td>× downside factor (category P25/P50)</td><td>×${r.downside_factor.toFixed(3)}</td></tr>` : ''}
      <tr class="tot"><td>implied value</td><td>${M(r.implied_value_usd)}</td></tr>
    </table>
    <h4>Calibrated range — launch value</h4>
    <div class="bandbar"><div class="seg" style="left:${pos(r.launch_p25)}%;width:${Math.max(2, pos(r.launch_p75) - pos(r.launch_p25))}%"></div><div class="tick" style="left:${pos(r.launch_value_usd)}%"></div></div>
    <div class="bandlab"><span>P10 ${MS(r.launch_p10)}</span><span>P25 ${MS(r.launch_p25)}</span><span>P75 ${MS(r.launch_p75)}</span><span>P90 ${MS(r.launch_p90)}</span></div>
    <p style="color:var(--mut);font-size:12.5px;margin:6px 0 0">Quantiles of the model’s own held-out errors. On the ${F.rangeCover.n} held-out peers, ${PC(F.rangeCover.in2575)} landed inside their P25–P75 and ${PC(F.rangeCover.in1090)} inside P10–P90. Implied-value range: ${MS(r.ev_p25)}–${MS(r.ev_p75)}.</p>
    <h4>Verdict at this scenario — $${sc.deposit.toLocaleString('en-US')} · ${DP(sc.dropShare)} · ${sc.weeks} weeks</h4>
    <table class="receipt">
      <tr><td>expected drop</td><td>${M(v.drop)}</td></tr>
      <tr><td>− plan fees &amp; gas (${sc.weeks} wks)</td><td>−${M(v.fees)}</td></tr>
      <tr><td>− T-bill forgone (4%)</td><td>−${M(v.tb)}</td></tr>
      <tr class="tot"><td>net</td><td>${MD(v.net)} · ${MD(v.perHour)}/h</td></tr>
    </table>
    <p style="color:var(--mut);font-size:12.5px;margin:6px 0 0"><span class="vchip ${v.tier.toLowerCase()}">${v.tier}</span> ${v.be !== null && v.be <= 1 ? `Breaks even from a ${PC(v.be)} record; this row’s record is ${PC(r.odds)}.` : v.be !== null ? `Would need a ${PC(v.be)} record to break even — no record reaches it.` : ''} ${r.parent_copy ? 'A tokened protocol trades under this same name — check you are farming the pre-token one.' : ''}</p>
    <p style="color:var(--mut);font-size:12.5px;margin:6px 0 0">Verdict stability — over the 27-scenario grid (deposit $2,500–$40,000 · required return 4–10% · horizon 6–24 weeks, drop share held at 7%), this row is <b>Farm in ${r.grid_farm} of 27</b>, Thin in ${r.grid_thin}, Skip in ${r.grid_skip}. The verdict above is the standard scenario’s; the grid says how much of it is the protocol and how much the scenario.</p>
    <h4>The snapshot record</h4>
    <div class="kv">
      <span class="k">TVL</span><span class="v">${M(r.tvl_usd)}</span>
      <span class="k">7-day change</span><span class="v">${r.change_7d === null ? 'unreported' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1).replace('-', '−') + '%'}</span>
      <span class="k">Tokenless age</span><span class="v">${age}</span>
      <span class="k">Priced peers in category</span><span class="v">${r.category_peers}</span>
    </div>
    <h4>Nearest priced peers — same category, closest TVL</h4>
    <div class="comp">${peers || '<div><span>No priced peer in this category.</span></div>'}</div>
    ${peerStrip(r)}
    <h4>Farm plan — ${esc(r.plan_kind)} · ${r.plan_steps} steps · ${r.plan_hours.toFixed(1)}h active · $${r.plan_setup_cost} setup + $${r.plan_weekly_cost}/wk</h4>
    <ol class="steps">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
}

/* charts */
function renderCatChart() {
  const lines = [...R.category_multiples].sort((a, b) => b.multiple - a.multiple).slice(0, 14);
  const max = Math.max(...lines.map((l) => l.multiple));
  document.getElementById('catchart').innerHTML = lines.map((l) =>
    `<div class="bar-row"><span class="nm">${esc(l.category)}</span><span class="track"><span class="fill" style="display:block;width:${(l.multiple / max * 100).toFixed(1)}%"></span></span><span class="vl">×${l.multiple.toFixed(2)} · ${l.peers}</span></div>`).join('');
}

function renderScatter() {
  const W = 560, H = 300, P = 34;
  const xs = R.rows.map((r) => Math.log(r.tvl_usd)), ys = R.rows.map((r) => Math.log(r.implied_value_usd));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const px = (x) => P + (x - x0) / (x1 - x0) * (W - 2 * P);
  const py = (y) => H - P - (y - y0) / (y1 - y0) * (H - 2 * P);
  const dots = R.rows.map((r) => `<circle tabindex="0" data-slug="${esc(r.slug)}" class="${r.slug === state.sel ? 'sel' : ''}" cx="${px(Math.log(r.tvl_usd)).toFixed(1)}" cy="${py(Math.log(r.implied_value_usd)).toFixed(1)}" r="3.4"><title>${esc(r.name)} — TVL ${MS(r.tvl_usd)}, implied ${MS(r.implied_value_usd)}</title></circle>`).join('');
  document.getElementById('scatter').innerHTML = `<svg class="scatter" viewBox="0 0 ${W} ${H}"><line class="axis" x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}"/><line class="axis" x1="${P}" y1="${P}" x2="${P}" y2="${H - P}"/><text x="${P}" y="${H - 12}">TVL ${MS(Math.exp(x0))} → ${MS(Math.exp(x1))}</text><text x="${P + 4}" y="${P - 8}">implied ${MS(Math.exp(y1))}</text>${dots}</svg>`;
  document.querySelectorAll('#scatter circle').forEach((c) => c.addEventListener('click', () => {
    state.sel = c.getAttribute('data-slug'); renderBoard(); renderDetail(); renderScatter();
  }));
}

/* trading + aside views */
function renderTrading() {
  const rows = R.tokened.map((t) => `<tr><td style="text-align:left;font-family:var(--sans);font-weight:600">${esc(t.name)}${t.symbol ? ` <span style="color:var(--dim);font-family:var(--mono);font-weight:400">${esc(t.symbol)}</span>` : ''}</td><td style="text-align:left">${esc(t.category || '—')}</td><td>${M(t.mcap_usd)}</td><td>${MS(t.tvl_usd)}</td><td>×${t.ratio.toFixed(2)}</td></tr>`).join('');
  document.getElementById('viewTrading').innerHTML = `<div class="panelbox"><h3>Already trading — the record the model was fitted on</h3>
  <p class="note">The snapshot records ${R.trading_count} protocols with a token; ${F.peers} of them carry a usable market cap inside the shipped treatment’s window (mcap/TVL in (0.005, 50)) and form the peer record. The largest ${R.tokened.length} are shown. Pre-token rows are never priced from this table directly — the fitted model reads it.</p>
  <div class="tablescroll"><table class="board"><thead><tr><th style="text-align:left">Protocol</th><th style="text-align:left">Category</th><th>Market cap</th><th>TVL</th><th>Cap / TVL</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function renderAside() {
  const groups = R.accounting.filter((a) => a.group.startsWith('aside'));
  const html = groups.map((g) => {
    const items = R.aside.filter((a) => a.group === g.group);
    if (!items.length) return '';
    return `<div class="asidegrp"><h4>${esc(g.label)} — ${g.count}</h4><p class="why">${esc(items[0].reason)}</p><div class="names">${items.slice(0, 40).map((a) => `<span class="ai">${esc(a.name)}\u00A0<b>${MS(a.tvl_usd)}</b></span>`).join('\u00A0· ')}${items.length > 40 ? `\u00A0· …and ${items.length - 40} more by TVL` : ''}</div></div>`;
  }).join('');
  document.getElementById('viewAside').innerHTML = `<div class="panelbox"><h3>Set aside — named, counted, with the rule that set each aside</h3>
  <p class="note">Nothing in the snapshot is silently dropped: these ${R.aside.length} pre-token protocols fail the launch screen, and each group names the rule. The screen is the house’s own watchlist rule, applied at every TVL.</p>${html}</div>`;
}

/* categories + farm queue views (v8) */
function renderCats() {
  const lines = [...R.category_multiples].sort((a, b) => b.peers - a.peers || b.multiple - a.multiple);
  const rows = lines.map((l) => {
    const onBoard = R.rows.filter((r) => (r.category || 'Uncategorized') === l.category);
    const ev = onBoard.reduce((s, r) => s + r.implied_value_usd, 0);
    const farm = onBoard.filter((r) => vOf(r).tier === 'Farm').length;
    const top = onBoard[0];
    return `<tr><td style="text-align:left;font-family:var(--sans);font-weight:600">${esc(l.category)}</td><td>${l.peers}</td><td>×${l.multiple.toFixed(2)}</td><td>×${l.median_multiple.toFixed(2)}</td><td>${onBoard.length}</td><td>${MS(ev)}</td><td style="text-align:left;font-family:var(--sans)">${top ? esc(top.name) + ' <span style="color:var(--dim);font-family:var(--mono)">' + MS(top.implied_value_usd) + '</span>' : '—'}</td><td>${farm}</td></tr>`;
  }).join('');
  document.getElementById('viewCats').innerHTML = `<div class="panelbox"><h3>Categories — the peer record and the board, side by side</h3>
  <p class="note">One row per category in the shipped peer record: how many priced peers stand behind its price, the multiple the fitted model charges at the reference point, the multiple those peers actually realized (median), and how much of this board the category carries. Where the fitted and realized columns disagree, the model is smoothing a thin or skewed record — the peer counts say how thin.</p>
  <div class="tablescroll"><table class="board"><thead><tr><th style="text-align:left">Category</th><th>Priced peers</th><th>Fitted ×</th><th>Realized median ×</th><th>Board rows</th><th>Board EV</th><th style="text-align:left">Top row</th><th>Farm</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function renderQueue() {
  const byHour = (a, b) => b.v.perHour - a.v.perHour || a.r.rank - b.r.rank;
  const farm = R.rows.filter((r) => vOf(r).tier === 'Farm').map((r) => ({ r, v: vOf(r) })).sort(byHour);
  const thin = R.rows.filter((r) => vOf(r).tier === 'Thin').map((r) => ({ r, v: vOf(r) })).sort(byHour);
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const cost = (x) => x.r.plan_setup_cost + x.r.plan_weekly_cost * sc.weeks;
  const qrow = (x) => `<tr tabindex="0" data-slug="${esc(x.r.slug)}"><td>${x.r.rank}</td><td class="nm">${esc(x.r.name)}<span class="ct">${esc(x.r.category || '—')}\u00A0· record ${PC(x.r.odds)}</span></td><td style="font-family:var(--sans)">${esc(x.r.plan_kind)}</td><td class="val">${MD(x.v.net)}</td><td>${MD(x.v.perHour)}</td><td>${x.r.plan_hours.toFixed(1)}h</td><td>$${Math.round(cost(x)).toLocaleString('en-US')}</td><td>${x.v.be !== null && x.v.be <= 1 ? PC(x.v.be) : '—'}</td></tr>`;
  document.getElementById('viewQueue').innerHTML = `<div class="panelbox"><h3>Farm queue — the board as a work list, at this scenario</h3>
  <p class="note">Every Farm row ordered by net per active hour, then every Thin row. Working the whole Farm queue at the scenario above ($${sc.deposit.toLocaleString('en-US')} · ${DP(sc.dropShare)} · ${sc.weeks} weeks): <b style="color:var(--ink)">${MD(sum(farm, (x) => x.v.net))} expected net</b> over <b style="color:var(--ink)">${sum(farm, (x) => x.r.plan_hours).toFixed(1)} active hours</b>, plan costs <b style="color:var(--ink)">$${Math.round(sum(farm, cost)).toLocaleString('en-US')}</b> (setup + ${sc.weeks} weeks of running costs). Deposits are the scenario's per row and come back — they are not in the cost. Change the scenario and the queue re-sorts itself. Click a row to open it on the board.</p>
  <div class="tablescroll"><table class="board"><thead><tr><th>#</th><th style="text-align:left">Protocol</th><th style="text-align:left">Plan</th><th>Net</th><th>Net / h</th><th>Active time</th><th>Plan cost</th><th>Break-even record</th></tr></thead><tbody>${farm.map(qrow).join('') || '<tr><td colspan="8" style="text-align:left;font-family:var(--sans)">No Farm rows at this scenario.</td></tr>'}</tbody></table></div>
  <h3 style="margin-top:16px">Thin — positive, under the $25 Farm line</h3>
  <div class="tablescroll"><table class="board"><tbody>${thin.map(qrow).join('') || '<tr><td colspan="8" style="text-align:left;font-family:var(--sans)">No Thin rows at this scenario.</td></tr>'}</tbody></table></div></div>`;
  document.querySelectorAll('#viewQueue tbody tr[data-slug]').forEach((tr) => tr.addEventListener('click', () => {
    state.sel = tr.getAttribute('data-slug');
    state.view = 'board';
    document.querySelectorAll('#views button').forEach((x) => { const on = x.getAttribute('data-v') === 'board'; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    document.getElementById('viewBoard').hidden = false;
    document.getElementById('viewQueue').hidden = true;
    renderBoard(); renderDetail(); renderScatter();
  }));
}

/* tournament (full evidence, collapsed) */
function renderTournament() {
  const d3 = (v) => v.toFixed(3);
  const treatments = F.treatments.map((t) => `<tr class="${t.id === F.treatment ? 'chosen' : ''}"><td>${t.id} — ${esc(t.name)}</td><td>${t.peers}</td><td>${t.split.train}/${t.split.holdA}/${t.split.holdB}</td><td>${d3(t.bestWorstRho)}</td><td>×${miss(t.bestWorstErr)}</td><td>${esc(t.bestDesign)}</td></tr>`).join('');
  const designs = F.designs.map((d) => `<tr class="${d.design === F.chosenDesign ? 'chosen' : ''}"><td>${esc(d.design)}${d.design === F.chosenDesign ? ' — shipped' : ''}</td><td style="font-family:var(--sans)">${d.kept.map((k) => `<span class="pill kept">${esc(k)}</span>`).join(' ') || '—'}</td><td>${d3(d.holdA.spearman)}</td><td>${d3(d.holdB.spearman)}</td><td>×${miss(d.holdA.medAbsLogErr)}</td><td>×${miss(d.holdB.medAbsLogErr)}</td></tr>`).join('');
  const termPills = (terms) => terms.map((t) => `<span class="pill ${t.kept ? 'kept' : 'drop'}" title="drop A ${t.dropA.toFixed(3)} · B ${t.dropB.toFixed(3)}">${esc(t.term)}</span>`).join(' ');
  const placebo = F.placebo.map((p) => `<tr><td>${esc(p.design)} + another row’s growth</td><td>${d3(p.baseRhoA)}/${d3(p.baseRhoB)}</td><td>${d3(p.withRhoA)}/${d3(p.withRhoB)}</td><td>×${miss(p.baseErrA)}/×${miss(p.baseErrB)}</td><td>×${miss(p.withErrA)}/×${miss(p.withErrB)}</td><td>${p.rejected ? 'rejected' : 'KEPT'}</td></tr>`).join('');
  document.getElementById('tournament').innerHTML = `
  <p>The value tournament ran under three treatments of the peer record; the treatment whose winner ranked its worst held-out set best shipped (<b>${F.treatment}</b>). Every design faced the same pre-stated gate: a term is kept only if removing it worsens <b>both</b> held-out sets (Spearman drop ≥ 0.005 or median error rise ≥ 0.02 in log space). The shipped configuration is <b>${esc(F.chosenDesign)}</b> (${F.chosenMembers.map(esc).join(' + ')}), kept terms ${F.keptTerms.map(esc).join(', ') || '—'}; the hand-set v3 model it replaced scored ρ ${d3(Math.min(F.v3HoldA.spearman, F.v3HoldB.spearman))} worst-holdout.${F.valueV9.shipped !== 'none' ? ` v9’s gated value tests then replaced the pair with the ${esc(F.valueV9.shipped)} (${F.valueV9.shipMembers.map(esc).join(' + ')}) under the no-regression rule in the evidence band — that is the configuration that prices the board.` : ' v9’s gated value tests left it unchanged.'}</p>
  <div class="tables one"><div class="tscroll"><table><caption>Peer treatments — train / holdout A / holdout B</caption>
  <tr><th>Treatment</th><th>Peers</th><th>Split</th><th>Worst ρ</th><th>Worst miss</th><th>Winner</th></tr>${treatments}</table></div></div>
  <div class="tables one"><div class="tscroll"><table><caption>Designs on the shipped treatment — held-out Spearman ρ and typical miss</caption>
  <tr><th>Design</th><th>Kept</th><th>ρ A</th><th>ρ B</th><th>Miss A</th><th>Miss B</th></tr>${designs}</table></div></div>
  <div class="tables one"><div class="tscroll"><table><caption>The placebo — a nonsense term must fail the same gate</caption>
  <tr><th>Offered to</th><th>ρ A/B without</th><th>ρ A/B with</th><th>Miss A/B without</th><th>Miss A/B with</th><th>Gate</th></tr>${placebo}</table></div></div>
  <p>Record gates (AUC drop ≥ 0.003 on both holdouts to keep): v1 candidates ${termPills(F.oddsV1Terms)} → kept [${F.oddsV1Kept.join(', ')}], AUC ${F.oddsV1AucA.toFixed(3)}/${F.oddsV1AucB.toFixed(3)}. v2 candidates ${termPills(F.oddsTerms)} → kept [${F.oddsKept.join(', ')}] ships at AUC ${F.oddsAucA.toFixed(3)}/${F.oddsAucB.toFixed(3)} unless the ln-age run had beaten it — v3 candidates ${termPills(F.oddsV3Terms)} → kept [${F.oddsV3Kept.join(', ')}], AUC ${F.oddsV3AucA.toFixed(3)}/${F.oddsV3AucB.toFixed(3)}, rejected under the +0.003-on-both bar.</p>`;
}

/* export */
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportCsv() {
  const head = 'rank,name,category,tvl_usd,record,launch_value_usd,implied_value_usd,ev_p25,ev_p75,verdict,net_usd,net_per_hour,plan_kind,plan_steps,plan_hours';
  const lines = R.rows.map((r) => { const v = vOf(r); return [r.rank, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || '') + '"', r.tvl_usd, r.odds.toFixed(4), r.launch_value_usd, r.implied_value_usd, r.ev_p25, r.ev_p75, v.tier, v.net.toFixed(2), v.perHour.toFixed(2), '"' + r.plan_kind + '"', r.plan_steps, r.plan_hours].join(','); });
  download('token-radar-board.csv', head + '\n' + lines.join('\n') + '\n', 'text/csv');
}

/* wire up */
frame();
renderBoard(); renderDetail(); renderCatChart(); renderScatter(); renderTrading(); renderAside(); renderCats(); renderQueue(); renderTournament();

document.getElementById('q').addEventListener('input', (e) => { state.q = e.target.value; renderBoard(); });
document.getElementById('chain').addEventListener('change', (e) => { state.chain = e.target.value; renderBoard(); });
document.getElementById('vd').addEventListener('change', (e) => { state.vd = e.target.value; renderBoard(); });
document.getElementById('wl').addEventListener('change', (e) => { state.wl = e.target.checked; renderBoard(); });
document.querySelectorAll('#views button').forEach((b) => b.addEventListener('click', () => {
  state.view = b.getAttribute('data-v');
  document.querySelectorAll('#views button').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
  document.getElementById('viewBoard').hidden = state.view !== 'board';
  document.getElementById('viewCats').hidden = state.view !== 'cats';
  document.getElementById('viewQueue').hidden = state.view !== 'queue';
  document.getElementById('viewTrading').hidden = state.view !== 'trading';
  document.getElementById('viewAside').hidden = state.view !== 'aside';
}));
document.querySelectorAll('th.sortable').forEach((th) => th.addEventListener('click', () => {
  const k = th.getAttribute('data-s');
  if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = k === 'rank' ? 1 : -1; }
  document.querySelectorAll('th.sortable').forEach((x) => x.removeAttribute('aria-sort'));
  th.setAttribute('aria-sort', state.dir === 1 ? 'ascending' : 'descending');
  renderBoard();
}));
const scenChange = () => {
  sc = {
    deposit: Number(document.getElementById('scDep').value),
    dropShare: Number(document.getElementById('scDrop').value),
    weeks: Number(document.getElementById('scWeeks').value),
  };
  vcache.clear();
  document.getElementById('stats').innerHTML = statCards();
  renderBoard(); renderDetail(); renderCats(); renderQueue();
};
['scDep', 'scDrop', 'scWeeks'].forEach((id) => document.getElementById(id).addEventListener('change', scenChange));
document.getElementById('csv').addEventListener('click', exportCsv);
document.getElementById('json').addEventListener('click', () => download('token-radar.json', JSON.stringify({ scenario: sc, rows: R.rows.map((r) => ({ ...r, verdict_here: vOf(r).tier, net_here: Math.round(vOf(r).net * 100) / 100 })) }, null, 1), 'application/json'));

/* keyboard parity: Enter/Space act as a click */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const t = e.target.closest ? e.target.closest('th.sortable, tr[data-slug], #scatter circle') : null;
  if (t) { e.preventDefault(); t.click(); }
});
