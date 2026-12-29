// =============================================================================
// app.js — HW10 page logic
// =============================================================================

import * as SP from "./processes.js";
import * as MN from "./multinomial.js";
import { DISTS, markov, chebyshev, cantelli } from "./inequalities.js";
import { ks } from "../../hw9/js/poisson.js";
import { phiHybrid } from "../../hw5/js/normal.js";
import { makeRng } from "../../hw3/js/rng.js";
import { histogram, lineChart } from "../../hw3/js/charts4.js";

const $ = (id) => document.getElementById(id);
const C = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)", "var(--muted)"];
const f = (v, d = 4) => (!isFinite(v) ? "—" : Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : v.toFixed(d));
const fp = (p) => (p < 1e-4 ? p.toExponential(1) : p.toFixed(4));
const Phi = (x) => phiHybrid(x).value;
function niceTicks(a, b, k = 5) {
  const raw = (b - a) / k, mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw);
  const out = []; for (let t = Math.ceil(a / step) * step; t <= b + 1e-9; t += step) out.push(+t.toPrecision(10));
  return out;
}
const relabel = (box, word) => box.querySelectorAll("rect > title").forEach((t) => { t.textContent = t.textContent.replace("attackers", word); });
const val = (id) => +$(id).value;

// =============================================================================
// Exercise 1 — ABM, GBM, OU
// =============================================================================
const PROC = [
  { key: "abm", title: "Brownian motion (the HW3 walk, rescaled)", color: C[1] },
  { key: "gbm", title: "Geometric Brownian motion", color: C[3] },
  { key: "ou", title: "Ornstein–Uhlenbeck (mean-reverting)", color: C[2] },
];

async function processesRun() {
  const n = val("sp-n"), m = val("sp-m"), T = val("sp-T"), noise = $("sp-noise").value;
  const P = {
    abm: { x0: val("ou-y0"), sigma: val("ou-sigma") },
    gbm: { s0: 1, mu: val("gbm-mu"), sigma: val("gbm-sigma") },
    ou: { y0: val("ou-y0"), theta: val("ou-theta"), m: val("ou-m"), sigma: val("ou-sigma") },
  };
  $("sp-run").disabled = true;
  const t0 = performance.now();
  const R = await SP.simulate({ noise, n, m, T, ...P, seed: val("sp-seed") || 1, onProgress: (x) => { $("sp-progress").style.width = `${x * 100}%`; } });
  $("sp-info").textContent = `${m.toLocaleString("en")} paths × ${n.toLocaleString("en")} steps of dt = ${f(R.dt, 4)} on [0, ${T}], ${noise === "rademacher"
    ? "driven by ±1 steps exactly as in HW3" : "driven by standard normal shocks (exact transition laws)"}; each path uses the same shocks for the three processes — ${((performance.now() - t0) / 1000).toFixed(2)} s.`;

  const last = R.times.length - 1, rows = [];
  for (const [i, pr] of PROC.entries()) {
    const th = (t) => SP.theory[pr.key](P[pr.key], t);
    // trajectories with theoretical bands
    const series = R.paths[pr.key].map((pts, j) => ({ name: j === 0 ? "sample paths" : "", color: pr.color, width: 1.1, pts }));
    const grid = Array.from({ length: 101 }, (_, k) => (k * T) / 100);
    if (pr.key === "gbm") {
      const q = (z) => grid.map((t) => { const h = th(t); return [t, Math.exp(h.lnMean + z * Math.sqrt(h.lnVar))]; });
      series.push({ name: "mean S₀e^(μt)", color: C[0], width: 2.2, pts: grid.map((t) => [t, th(t).mean]) });
      series.push({ name: "median S₀e^((μ−σ²/2)t)", color: C[6], width: 2, dash: "2 3", pts: grid.map((t) => [t, th(t).median]) });
      series.push({ name: "2.5% / 97.5% quantiles", color: C[0], dash: "6 4", width: 1.4, pts: q(1.959964) });
      series.push({ name: "", color: C[0], dash: "6 4", width: 1.4, pts: q(-1.959964) });
    } else {
      const b = (z) => grid.map((t) => { const h = th(t); return [t, h.mean + z * Math.sqrt(h.var)]; });
      series.push({ name: "theoretical mean", color: C[0], width: 2.2, pts: grid.map((t) => [t, th(t).mean]) });
      series.push({ name: "mean ± 1.96 sd", color: C[0], dash: "6 4", width: 1.4, pts: b(1.959964) });
      series.push({ name: "", color: C[0], dash: "6 4", width: 1.4, pts: b(-1.959964) });
    }
    const ys = series.flatMap((s) => s.pts.map((p) => p[1]));
    let yMin = Math.min(...ys), yMax = Math.max(...ys);
    if (pr.key === "gbm") { yMin = 0; yMax = Math.min(yMax, 4 * SP.quantile(R.at.gbm[last], 0.975)); }
    lineChart($(`sp-tr-${pr.key}`), series, { xMin: 0, xMax: T, yMin, yMax, xTicks: niceTicks(0, T), yTicks: niceTicks(yMin, yMax, 4), xFmt: String,
      yFmt: (v) => String(+v.toPrecision(3)), xTitle: "time t", H: 260 });

    // mean and variance over time
    const emp = R.times.map((t, c) => [t, SP.mean(R.at[pr.key][c]), SP.variance(R.at[pr.key][c])]);
    const vMax = Math.max(...emp.map((e) => e[2]), ...grid.map((t) => th(t).var)) * 1.05;
    lineChart($(`sp-var-${pr.key}`), [
      { name: "empirical variance", color: pr.color, dots: true, noLine: true, pts: emp.map((e) => [e[0], e[2]]) },
      { name: "theory", color: C[0], dash: "5 4", pts: grid.map((t) => [t, th(t).var]) },
    ], { xMin: 0, xMax: T, yMin: 0, yMax: vMax, xTicks: niceTicks(0, T, 3), yTicks: niceTicks(0, vMax, 3), xFmt: String, yFmt: (v) => String(+v.toPrecision(3)), W: 320, H: 200, xTitle: "t" });

    // distribution at time T
    const h = th(T), final = R.at[pr.key][last];
    const data = pr.key === "gbm" ? Array.from(final, Math.log) : Array.from(final);
    const mu = pr.key === "gbm" ? h.lnMean : h.mean, sd = Math.sqrt(pr.key === "gbm" ? h.lnVar : h.var);
    const e = []; for (let x = mu - 4 * sd; x <= mu + 4 * sd + 1e-9; x += sd / 5) e.push(x);
    histogram($(`sp-fin-${pr.key}`), data, { edges: e, curve: (x) => Math.exp(-0.5 * ((x - mu) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI)), W: 320, H: 190, color: pr.color,
      title: pr.key === "gbm" ? "ln S_T vs normal" : `X_T vs N(mean, var)`, xTicks: [mu - 3 * sd, mu, mu + 3 * sd].map((v) => +(Math.round(v / (sd / 100)) * (sd / 100)).toPrecision(3)) });
    relabel($(`sp-fin-${pr.key}`), "paths");
    // with ±1 shocks BM and ln S live on a lattice of spacing h = 2σ√dt: compare the ECDF with the normal CDF
    // at the middle of each gap (continuity correction), otherwise the jumps alone inflate the KS distance
    const lat = noise === "rademacher" && pr.key !== "ou" ? 2 * (pr.key === "gbm" ? P.gbm.sigma : P.abm.sigma) * Math.sqrt(R.dt) : 0;
    const k = lat ? latticeKs(data, (x) => Phi((x + lat / 2 - mu) / sd)) : ks(data, (x) => Phi((x - mu) / sd));
    rows.push(`<tr><td>${pr.title}</td><td>${f(h.mean)}</td><td>${f(SP.mean(final))}</td><td>${f(h.var)}</td><td>${f(SP.variance(final))}</td>
      <td>${pr.key === "gbm" ? `${f(h.median)} / ${f(SP.quantile(final, 0.5))}` : "—"}</td><td>${fp(k.p)}</td></tr>`);
  }
  $("sp-table").innerHTML = `<thead><tr><th>process at t = T</th><th>E theory</th><th>mean (sim.)</th><th>Var theory</th><th>variance (sim.)</th>
    <th>median theory / sim.</th><th>KS p-value vs the normal law of X_T (ln S_T for GBM)${noise === "rademacher" ? ", lattice-corrected" : ""}</th></tr></thead><tbody>${rows.join("")}</tbody>`;
  const g = P.gbm, below = R.at.gbm[last].filter((v) => v < g.s0).length / m;
  const half = Math.log(2) / P.ou.theta, sInf = P.ou.sigma / Math.sqrt(2 * P.ou.theta);
  $("sp-stats").innerHTML = `
    <div class="stat"><div class="v">${f(100 * below, 1)}%</div><div class="l">GBM paths ending below S₀ (theory ${f(100 * Phi(-(g.mu - g.sigma ** 2 / 2) * Math.sqrt(T) / g.sigma), 1)}%)</div></div>
    <div class="stat"><div class="v">${f(half, 3)}</div><div class="l">OU half-life ln 2 / θ: time to close half the gap to m</div></div>
    <div class="stat"><div class="v">${f(sInf, 3)}</div><div class="l">OU stationary sd σ/√(2θ): the band never widens beyond this</div></div>
    <div class="stat"><div class="v">${f(Math.sqrt(P.abm.sigma ** 2 * T), 3)}</div><div class="l">Brownian sd at T, σ√T: keeps growing</div></div>`;
  $("sp-run").disabled = false;
}

// =============================================================================
// Exercise 2 — Multinomial → Poisson
// =============================================================================
async function multinomialRun() {
  const lams = [val("mn-l1"), val("mn-l2"), val("mn-l3")], L = lams.reduce((a, b) => a + b, 0);
  // exact TV for a range of n
  const ns = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 1e4, 1e5, 1e6].filter((n) => n > 2 * L);
  const tvs = ns.map((n) => [n, MN.tv(lams, n)]), tv1 = ns.map((n) => [n, MN.tv([lams[0]], n)]);
  lineChart($("mn-tv"), [
    { name: "TV(multinomial vector, product of Poissons) — exact", color: C[1], dots: true, pts: tvs },
    { name: "TV(Binomial(n, λ₁/n), Poisson(λ₁)) — one category", color: C[2], dots: true, dash: "4 3", pts: tv1 },
    { name: "coupling bound Λ²/n", color: C[0], dash: "6 4", pts: ns.map((n) => [n, Math.min(1, (L * L) / n)]) },
  ], { xLog: true, yLog: true, xMin: ns[0], xMax: 1e6, yMin: 1e-7, yMax: 1, xTicks: [10, 100, 1e3, 1e4, 1e5, 1e6], yTicks: [1e-7, 1e-5, 1e-3, 1e-1, 1],
    xFmt: (v) => (v >= 1e4 ? v.toExponential(0).replace("+", "") : String(v)), yFmt: (v) => v.toExponential(0).replace("+", ""), xTitle: "number of trials n (log)", yTitle: "total variation (log)", H: 280 });
  $("mn-tv-table").innerHTML = `<thead><tr><th>n</th>${tvs.map((t) => `<th>${t[0].toLocaleString("en")}</th>`).join("")}</tr></thead><tbody>
    <tr><td>TV exact</td>${tvs.map((t) => `<td>${t[1].toExponential(2)}</td>`).join("")}</tr>
    <tr><td>n · TV</td>${tvs.map((t) => `<td>${(t[0] * t[1]).toFixed(3)}</td>`).join("")}</tr></tbody>`;

  // simulation at the chosen n
  const n = val("mn-n"), m = val("mn-m");
  const S = await MN.sampleMultinomial(lams, n, m, val("mn-seed") || 1, (x) => { $("mn-progress").style.width = `${x * 100}%`; });
  const maxA = Math.ceil(lams[0] + 4 * Math.sqrt(lams[0]) + 3), freq = new Array(maxA + 1).fill(0);
  for (const v of S[0]) if (v <= maxA) freq[v]++;
  lineChart($("mn-marg"), [
    { name: `simulated N₁ (n = ${n.toLocaleString("en")})`, color: C[1], dots: true, noLine: true, pts: freq.map((c, a) => [a, c / m]) },
    { name: `Binomial(n, λ₁/n) exact`, color: C[2], dash: "2 3", pts: freq.map((_, a) => [a, MN.binomPmf(a, n, lams[0] / n)]) },
    { name: `Poisson(λ₁ = ${lams[0]})`, color: C[0], dash: "6 4", pts: freq.map((_, a) => [a, MN.poissonPmf(a, lams[0])]) },
  ], { xMin: 0, xMax: maxA, yMin: 0, yMax: Math.max(...freq.map((c) => c / m), MN.poissonPmf(Math.floor(lams[0]), lams[0])) * 1.15,
    xTicks: niceTicks(0, maxA), xFmt: String, yFmt: (v) => v.toFixed(2), xTitle: "a", yTitle: "P(N₁ = a)", H: 250 });
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, vr = (a) => { const u = mean(a); return a.reduce((s, v) => s + (v - u) ** 2, 0) / (a.length - 1); };
  const cov = (a, b) => { const ua = mean(a), ub = mean(b); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - ua) * (b[i] - ub); return s / (a.length - 1); };
  const p = lams.map((l) => l / n), r12 = cov(S[0], S[1]) / Math.sqrt(vr(S[0]) * vr(S[1]));
  const r12th = -Math.sqrt((p[0] * p[1]) / ((1 - p[0]) * (1 - p[1])));
  // independence check: P(N₁ = 0, N₂ = 0) vs P(N₁ = 0)·P(N₂ = 0)
  let z1 = 0, z2 = 0, z12 = 0; for (let j = 0; j < m; j++) { const a = S[0][j] === 0, b = S[1][j] === 0; z1 += a; z2 += b; z12 += a && b; }
  $("mn-stats").innerHTML = `
    <div class="stat"><div class="v">${f(mean(S[0]), 3)} / ${f(vr(S[0]), 3)}</div><div class="l">mean / variance of N₁: theory nλ₁/n = ${lams[0]} and λ₁(1 − λ₁/n) = ${f(lams[0] * (1 - p[0]), 3)}</div></div>
    <div class="stat"><div class="v">${f(r12, 4)}</div><div class="l">corr(N₁, N₂) simulated; theory ${f(r12th, 5)} → 0</div></div>
    <div class="stat"><div class="v">${f(z12 / m, 4)} vs ${f((z1 / m) * (z2 / m), 4)}</div><div class="l">P(N₁ = 0, N₂ = 0) vs P(N₁ = 0)·P(N₂ = 0): independence in the limit (Poisson: ${f(Math.exp(-lams[0] - lams[1]), 4)})</div></div>`;
}

// =============================================================================
// Exercise 3 — Markov and Chebyshev
// =============================================================================
function inequalitiesRun() {
  const D = DISTS[$("iq-dist").value], rng = makeRng(val("iq-seed") || 1), N = 200000;
  const xs = new Float64Array(N); for (let i = 0; i < N; i++) xs[i] = D.sample(rng);
  const mcTail = (a) => { let c = 0; for (const x of xs) if (x >= a) c++; return c / N; };
  const mcDev = (k) => { let c = 0; const t = k * D.sd; for (const x of xs) if (Math.abs(x - D.mean) >= t - 1e-12) c++; return c / N; };
  // Markov
  if (D.nonneg) {
    const as = []; for (let a = D.mean; a <= D.mean * 10 + 1e-9; a += D.mean / 4) as.push(+a.toPrecision(10));
    lineChart($("iq-markov"), [
      { name: "Markov bound E[X]/a", color: C[0], dash: "6 4", pts: as.map((a) => [a, markov(D.mean, a)]) },
      { name: "exact P(X ≥ a)", color: C[1], pts: as.map((a) => [a, D.tail(a) >= 1e-6 ? D.tail(a) : null]) },
      { name: "simulated (200,000 draws)", color: C[3], dots: true, noLine: true, pts: as.filter((_, i) => i % 2 === 0).map((a) => [a, mcTail(a) || null]) },
    ], { yLog: true, xMin: as[0], xMax: as[as.length - 1], yMin: 1e-6, yMax: 1, xTicks: niceTicks(as[0], as[as.length - 1]), yTicks: [1e-6, 1e-4, 1e-2, 1],
      xFmt: (v) => String(+v.toPrecision(3)), yFmt: (v) => v.toExponential(0).replace("+", ""), xTitle: "a", yTitle: "P(X ≥ a) (log)", H: 260 });
  } else $("iq-markov").innerHTML = `<p class="bad">This distribution takes negative values: Markov's inequality does not apply to X (it applies to |X| or (X − μ)², which is how Chebyshev is obtained).</p>`;
  // Chebyshev
  const ks = []; for (let k = 1; k <= 6 + 1e-9; k += 0.25) ks.push(k);
  lineChart($("iq-cheb"), [
    { name: "Chebyshev bound 1/k²", color: C[0], dash: "6 4", pts: ks.map((k) => [k, chebyshev(k)]) },
    { name: "exact P(|X − μ| ≥ kσ)", color: C[1], pts: ks.map((k) => [k, D.dev(k) >= 1e-9 ? D.dev(k) : null]) },
    { name: "simulated", color: C[3], dots: true, noLine: true, pts: ks.filter((_, i) => i % 2 === 0).map((k) => [k, mcDev(k) || null]) },
    { name: "normal tail 2Q(k), for comparison", color: C[6], dash: "2 3", pts: ks.map((k) => [k, 2 * phiHybrid(-k).value]) },
  ], { yLog: true, xMin: 1, xMax: 6, yMin: 1e-9, yMax: 1, xTicks: [1, 2, 3, 4, 5, 6], yTicks: [1e-9, 1e-6, 1e-3, 1], xFmt: String,
    yFmt: (v) => v.toExponential(0).replace("+", ""), xTitle: "k (deviation in standard deviations)", yTitle: "probability (log)", H: 260 });
  const rows = [2, 3, 4, 5].map((k) => `<tr><td>${k}</td><td>${f(chebyshev(k))}</td><td>${f(D.dev(k), 6)}</td><td>${f(mcDev(k), 6)}</td>
    <td>${D.dev(k) > 0 ? f(chebyshev(k) / D.dev(k), 1) + "×" : "∞"}</td><td>${f(2 * phiHybrid(-k).value, 6)}</td></tr>`);
  $("iq-table").innerHTML = `<thead><tr><th>k</th><th>Chebyshev 1/k²</th><th>exact P(|X − μ| ≥ kσ)</th><th>simulated</th><th>bound / exact</th><th>normal 2Q(k)</th></tr></thead><tbody>${rows.join("")}</tbody>`;
  const alpha = val("iq-alpha") / 100;
  $("iq-thr").innerHTML = `
    <div class="stat"><div class="v">k = ${f(1 / Math.sqrt(alpha), 2)}</div><div class="l">two-sided threshold with false-alarm rate ≤ ${alpha * 100}% for ANY distribution (Chebyshev)</div></div>
    <div class="stat"><div class="v">k = ${f(Math.sqrt(1 / alpha - 1), 2)}</div><div class="l">one-sided threshold, Cantelli 1/(1 + k²)</div></div>
    <div class="stat"><div class="v">k = ${f(-normalQuantile(alpha / 2), 2)}</div><div class="l">two-sided threshold if X were normal — valid only under that assumption</div></div>
    <div class="stat"><div class="v">${f(D.dev(1 / Math.sqrt(alpha)), 6)}</div><div class="l">actual false-alarm rate of the Chebyshev threshold for the chosen distribution</div></div>`;
  void cantelli;
}
/** KS distance for lattice data: ECDF just after each distinct value vs the corrected CDF; asymptotic p-value (conservative). */
function latticeKs(sample, cdf) {
  const a = Float64Array.from(sample).sort(), n = a.length; let D = 0, i = 0;
  while (i < n) { let j = i; while (j + 1 < n && Math.abs(a[j + 1] - a[i]) < 1e-9) j++; D = Math.max(D, Math.abs((j + 1) / n - cdf(a[i]))); i = j + 1; }
  const x = (Math.sqrt(n) + 0.12 + 0.11 / Math.sqrt(n)) * D; let p = 0;
  for (let r = 1; r <= 100; r++) p += 2 * (r % 2 ? 1 : -1) * Math.exp(-2 * r * r * x * x);
  return { D, p: Math.min(1, Math.max(0, p)) };
}
function normalQuantile(p) { let lo = -40, hi = 40; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (Phi(mid) < p) lo = mid; else hi = mid; } return (lo + hi) / 2; }

// =============================================================================
// Boot
// =============================================================================
$("sp-run").onclick = processesRun;
for (const id of ["sp-noise", "sp-n", "sp-m", "sp-T"]) $(id).addEventListener("change", processesRun);
for (const id of ["gbm-mu", "gbm-sigma", "ou-theta", "ou-m", "ou-sigma", "ou-y0"]) $(id).addEventListener("input", () => { $(`${id}-v`).textContent = $(id).value; });
for (const id of ["gbm-mu", "gbm-sigma", "ou-theta", "ou-m", "ou-sigma", "ou-y0"]) $(id).addEventListener("change", processesRun);
$("mn-run").onclick = multinomialRun;
for (const id of ["mn-l1", "mn-l2", "mn-l3", "mn-n", "mn-m"]) $(id).addEventListener("change", multinomialRun);
for (const id of ["iq-dist", "iq-alpha"]) $(id).addEventListener("change", inequalitiesRun);
inequalitiesRun();
multinomialRun().then(processesRun).catch((e) => console.error(e));
