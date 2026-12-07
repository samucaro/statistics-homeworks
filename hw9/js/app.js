// =============================================================================
// app.js — HW9 page logic
// =============================================================================

import * as P from "./poisson.js";
import { polyfit, pearson } from "./polyreg.js";
import { betaCdf } from "../../hw7/js/bayes.js";
import { makeRng } from "../../hw3/js/rng.js";
import { histogram, lineChart } from "../../hw3/js/charts4.js";
import { el } from "../../hw1/js/charts.js";

const $ = (id) => document.getElementById(id);
const C = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)", "var(--muted)"];
const f = (v, d = 4) => (!isFinite(v) ? "—" : Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : v.toFixed(d));
const fp = (p) => (p < 1e-4 ? p.toExponential(1) : p.toFixed(4));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const normal = (rng) => { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };
function niceTicks(a, b, k = 5) {
  const raw = (b - a) / k, mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw);
  const out = []; for (let t = Math.ceil(a / step) * step; t <= b + 1e-9; t += step) out.push(+t.toPrecision(10));
  return out;
}

// the shared histogram (HW3) labels bin tooltips "attackers": relabel them here
const relabel = (box, word) => box.querySelectorAll("rect > title").forEach((t) => { t.textContent = t.textContent.replace("attackers", word); });

// =============================================================================
// Exercise 1 — Poisson process
// =============================================================================
async function poissonRun() {
  const lambda = +$("pp-lambda").value, m = +$("pp-m").value, method = $("pp-method").value, K = 10;
  // horizon long enough that every path has at least K arrivals with overwhelming probability
  const T = (K + 8 * Math.sqrt(K) + 10) / lambda;
  $("pp-run").disabled = true;
  const t0 = performance.now();
  const sim = await P.simulate({ lambda, T, m, method, seed: +$("pp-seed").value || 1, onProgress: (x) => { $("pp-progress").style.width = `${x * 100}%`; } });
  const ms = performance.now() - t0;
  const paths = sim.paths;
  $("pp-info").innerHTML = `${m.toLocaleString("en")} independent realisations on [0, ${f(T, 2)}] (λT = ${f(lambda * T, 1)}), ${method === "slots"
    ? `built slot by slot from the definition: ${sim.nSlots.toLocaleString("en")} slots of width Δ = ${f(sim.dt, 5)}, arrival probability λΔ = 0.001 per slot`
    : "built as N(T) ~ Poisson(λT) uniform points, sorted"} — ${(ms / 1000).toFixed(1)} s. No exponential random numbers are used.`;

  // sample paths N(t)
  const tMax = Math.min(T, 15 / lambda);
  const series = paths.slice(0, 8).map((a, i) => {
    const pts = [[0, 0]]; let n = 0;
    for (const t of a) { if (t > tMax) break; pts.push([t, n]); n++; pts.push([t, n]); }
    pts.push([tMax, n]);
    return { name: i === 0 ? "sample paths N(t)" : "", color: C[1], pts, width: 1.2 };
  });
  series.push({ name: "E[N(t)] = λt", color: C[0], dash: "6 4", pts: [[0, 0], [tMax, lambda * tMax]] });
  lineChart($("pp-paths"), series, { xMin: 0, xMax: tMax, yMin: 0, yMax: Math.ceil(lambda * tMax * 1.5), xTicks: niceTicks(0, tMax), yTicks: niceTicks(0, Math.ceil(lambda * tMax * 1.5)),
    xFmt: (v) => String(v), yFmt: (v) => String(v), xTitle: "time t", yTitle: "N(t)" });

  // interarrival times: the first K gaps of each path (never cut by the horizon)
  const gaps = [];
  for (const a of paths) for (let k = 1; k <= Math.min(K, a.length); k++) gaps.push(a[k - 1] - (k > 1 ? a[k - 2] : 0));
  const top = 5 / lambda, edges = []; for (let e = 0; e <= top + 1e-9; e += top / 40) edges.push(e);
  histogram($("pp-gaps"), gaps, { edges, curve: (t) => P.expPdf(t, lambda), W: 620, H: 240, color: "var(--s2)", title: `${gaps.length.toLocaleString("en")} interarrival times · dashed: λe^(−λt)`,
    xTicks: niceTicks(0, top) });
  relabel($("pp-gaps"), "gaps");
  const ksG = P.ks(gaps, (t) => P.expCdf(t, lambda));
  const T1 = [], T2 = [];
  for (const a of paths) if (a.length >= 2) { T1.push(a[0]); T2.push(a[1] - a[0]); }
  const s = 0.5 / lambda, t = 0.5 / lambda, over = gaps.filter((v) => v > s);
  $("pp-gap-stats").innerHTML = `
    <div class="stat"><div class="v">${f(P.mean(gaps))}</div><div class="l">mean (theory 1/λ = ${f(1 / lambda)})</div></div>
    <div class="stat"><div class="v">${f(P.variance(gaps))}</div><div class="l">variance (theory 1/λ² = ${f(1 / lambda ** 2)})</div></div>
    <div class="stat"><div class="v">${f(ksG.D)} · p = ${fp(ksG.p)}</div><div class="l">KS distance to Exp(λ) and p-value</div></div>
    <div class="stat"><div class="v">${f(P.corr(T1, T2), 4)}</div><div class="l">corr(T₁, T₂): independence of gaps (theory 0)</div></div>
    <div class="stat"><div class="v">${f(over.filter((v) => v > s + t).length / over.length)} vs ${f(gaps.filter((v) => v > t).length / gaps.length)}</div>
      <div class="l">memorylessness: P(T &gt; s+t | T &gt; s) vs P(T &gt; t), s = t = 1/(2λ) (theory e^(−1/2) = ${f(Math.exp(-0.5))})</div></div>`;

  // arrival times Sₖ for k = 1, 3, 10
  $("pp-arrivals").innerHTML = "";
  const rows = [];
  for (const [i, k] of [1, 3, 10].entries()) {
    const { obs, censored } = P.arrivalTimes(paths, k);
    const cell = document.createElement("div");
    $("pp-arrivals").appendChild(cell);
    const hi = (k + 4 * Math.sqrt(k)) / lambda, e2 = []; for (let e = 0; e <= hi + 1e-9; e += hi / 36) e2.push(e);
    histogram(cell, obs, { edges: e2, curve: (x) => P.erlangPdf(x, k, lambda), W: 320, H: 190, color: C[i + 1], title: `S${k}: k = ${k}`, xTicks: niceTicks(0, hi, 3) });
    relabel(cell, "paths");
    const kk = P.ks(obs, (x) => P.erlangCdf(x, k, lambda));
    rows.push(`<tr><td>S${k}</td><td>${f(P.mean(obs))} <span class="muted">(${f(k / lambda)})</span></td><td>${f(P.variance(obs))} <span class="muted">(${f(k / lambda ** 2)})</span></td>
      <td>${f(kk.D)}</td><td>${fp(kk.p)}</td><td>${censored}</td></tr>`);
  }
  $("pp-arr-table").innerHTML = `<thead><tr><th>arrival time</th><th>mean <span class="muted">(k/λ)</span></th><th>variance <span class="muted">(k/λ²)</span></th><th>KS distance to Erlang(k, λ)</th><th>KS p-value</th><th>paths with Sₖ &gt; T</th></tr></thead><tbody>${rows.join("")}</tbody>`;

  // counts N(t₀)
  const t0c = 4 / lambda, counts = paths.map((a) => { let n = 0; for (const x of a) { if (x <= t0c) n++; else break; } return n; });
  const maxN = 14, emp = new Array(maxN + 1).fill(0); counts.forEach((c) => { if (c <= maxN) emp[c]++; });
  lineChart($("pp-counts"), [
    { name: "empirical frequency of N(t₀) = n", color: C[1], dots: true, noLine: true, pts: emp.map((c, n) => [n, c / m]) },
    { name: "Poisson(λt₀) pmf, λt₀ = 4", color: C[0], dash: "5 4", dots: true, pts: emp.map((_, n) => [n, P.poissonPmf(n, lambda * t0c)]) },
  ], { xMin: 0, xMax: maxN, yMin: 0, yMax: 0.25, xTicks: [0, 2, 4, 6, 8, 10, 12, 14], yTicks: [0, 0.05, 0.1, 0.15, 0.2, 0.25], xFmt: String, yFmt: (v) => v.toFixed(2),
    xTitle: "n", yTitle: "P(N(t₀) = n)", H: 260 });
  $("pp-count-stats").innerHTML = `<div class="stat"><div class="v">${f(P.mean(counts), 3)} / ${f(P.variance(counts), 3)}</div><div class="l">mean / variance of N(t₀) (both λt₀ = 4)</div></div>
    <div class="stat"><div class="v">${f(P.variance(counts) / P.mean(counts), 3)}</div><div class="l">index of dispersion Var/Mean (Poisson: 1)</div></div>`;

  // the pitfall: pooling ALL gaps observed in a short fixed window
  const W = 5 / lambda, pooled = [];
  for (const a of paths) { let prev = 0; for (const x of a) { if (x > W) break; pooled.push(x - prev); prev = x; } }
  const ksP = P.ks(pooled, (x) => P.expCdf(x, lambda));
  $("pp-bias").innerHTML = `<div class="stat"><div class="v">${f(P.mean(pooled))}</div><div class="l">mean of all complete gaps inside [0, ${f(W, 2)}] (λW = 5); theory 1/λ = ${f(1 / lambda)}</div></div>
    <div class="stat"><div class="v">${f(ksP.D)} · p = ${fp(ksP.p)}</div><div class="l">KS against Exp(λ): ${ksP.p < 0.01 ? "<b class='bad'>rejected</b>" : "not rejected"}</div></div>`;
  $("pp-run").disabled = false;
}

// =============================================================================
// Exercise 2 — parabola, R²
// =============================================================================
function parseCSV(text) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ";" : ",";
  const split = (l) => l.split(sep).map((v) => v.trim().replace(/^"(.*)"$/, "$1"));
  const header = split(lines[0]);
  return { header, records: lines.slice(1).map((l) => { const v = split(l); return Object.fromEntries(header.map((h, i) => [h, v[i] ?? ""])); }) };
}
const cache = {};
const load = async (path) => (cache[path] ??= parseCSV(await (await fetch(path)).text()));

async function regData() {
  const key = $("rg-ds").value;
  $("rg-opt-syn").hidden = key !== "synthetic"; $("rg-opt-custom").hidden = key !== "custom";
  if (key === "synthetic") {
    const n = +$("rg-n").value, c = +$("rg-c").value, sigma = +$("rg-noise").value, rng = makeRng(+$("rg-seed").value || 1);
    const [lo, hi] = $("rg-range").value === "sym" ? [-3, 3] : [0, 6];
    const x = [], y = [];
    for (let i = 0; i < n; i++) { const xv = lo + (hi - lo) * rng(); x.push(xv); y.push(1 + 0.5 * xv + c * xv * xv + sigma * normal(rng)); }
    return { x, y, xl: "x", yl: "y = 1 + 0.5x + c·x² + noise" };
  }
  if (key === "square") {
    const rng = makeRng(3), x = [], y = [];
    for (let i = 0; i < 100; i++) { const u = 4 * rng() - 2; x.push(u); y.push(u * u + 0.3 * normal(rng)); }
    return { x, y, xl: "X", yl: "Y = X² + noise" };
  }
  if (key === "ansII") {
    const d = await load("../hw8/data/anscombe.csv"), rows = d.records.filter((r) => r.set === "II");
    return { x: rows.map((r) => +r.x), y: rows.map((r) => +r.y), xl: "x (Anscombe II)", yl: "y" };
  }
  if (key === "galton") {
    const d = await load("../hw8/data/galton-father-son.csv");
    return { x: d.records.map((r) => +r.father_height_in), y: d.records.map((r) => +r.son_height_in), xl: "father's height (in)", yl: "son's height (in)" };
  }
  const d = parseCSV($("rg-csv").value);
  for (const id of ["rg-x", "rg-y"]) { const sel = $(id); if ([...sel.options].map((o) => o.value).join() !== d.header.join()) sel.innerHTML = d.header.map((h) => `<option>${esc(h)}</option>`).join(""); }
  if ($("rg-x").value === $("rg-y").value && d.header.length > 1) { $("rg-x").value = d.header[d.header.length - 2]; $("rg-y").value = d.header[d.header.length - 1]; }
  const pr = d.records.map((r) => [parseFloat(r[$("rg-x").value]), parseFloat(r[$("rg-y").value])]).filter(([a, b]) => isFinite(a) && isFinite(b));
  return { x: pr.map((p) => p[0]), y: pr.map((p) => p[1]), xl: $("rg-x").value, yl: $("rg-y").value };
}

async function regressionRun() {
  const D = await regData(), n = D.x.length;
  const L = polyfit(D.x, D.y, 1), Q = polyfit(D.x, D.y, 2);
  if (!L || !Q || n < 4) { $("rg-table").innerHTML = `<tr><td class="bad">Need at least 4 points with 3 distinct x values.</td></tr>`; return; }
  const r = pearson(D.x, D.y);
  // partial correlation of y and x² given x: correlate the residuals of y and of x² after regressing each on (1, x)
  const z = D.x.map((x) => x * x), Lz = polyfit(D.x, z, 1);
  const rp = pearson(L.residuals, Lz.residuals);
  const identity = L.R2 + (1 - L.R2) * rp * rp;
  // F-test of H₀: c = 0  (does the x² term improve the fit?)
  const F = ((L.SSE - Q.SSE) / 1) / (Q.SSE / (n - 3));
  const pF = betaCdf((n - 3) / (n - 3 + F), (n - 3) / 2, 0.5);
  drawFits(D, L, Q);
  const [a, b, c] = Q.beta;
  $("rg-table").innerHTML = `
    <thead><tr><th></th><th>straight line ŷ = a + b·x</th><th>parabola ŷ = a + b·x + c·x²</th></tr></thead><tbody>
    <tr><td>coefficients</td><td class="mono">a = ${f(L.beta[0])}, b = ${f(L.beta[1])}</td><td class="mono">a = ${f(a)}, b = ${f(b)}, c = ${f(c, 5)}</td></tr>
    <tr><td>SSE (residual)</td><td>${f(L.SSE)}</td><td>${f(Q.SSE)}</td></tr>
    <tr><td>SST = SSR + SSE</td><td>${f(L.SST)} = ${f(L.SSR)} + ${f(L.SSE)}</td><td>${f(Q.SST)} = ${f(Q.SSR)} + ${f(Q.SSE)}</td></tr>
    <tr><td><b>R² = 1 − SSE/SST</b></td><td><b>${f(L.R2, 6)}</b></td><td><b>${f(Q.R2, 6)}</b></td></tr>
    <tr><td>Pearson r(x, y)²</td><td>${f(r * r, 6)} <b class="ok">= R²</b></td><td>${f(r * r, 6)} ${Math.abs(Q.R2 - r * r) < 1e-9 ? '<b class="ok">= R²</b>' : '<b class="bad">≠ R²</b>'}</td></tr>
    <tr><td>corr(y, ŷ)² (multiple correlation R²)</td><td>${f(pearson(D.y, L.yhat) ** 2, 6)}</td><td>${f(pearson(D.y, Q.yhat) ** 2, 6)} <b class="ok">= R²</b></td></tr>
    <tr><td>adjusted R² = 1 − (1 − R²)(n − 1)/(n − p)</td><td>${f(L.adjR2, 6)}</td><td>${f(Q.adjR2, 6)}</td></tr></tbody>`;
  $("rg-stats").innerHTML = `
    <div class="stat"><div class="v">${f(Q.R2 - L.R2, 6)}</div><div class="l">gain R²_parabola − R²_line (never negative)</div></div>
    <div class="stat"><div class="v">${f(rp, 4)}</div><div class="l">partial correlation of y and x² given x</div></div>
    <div class="stat"><div class="v">${f(identity, 6)}</div><div class="l">R²_line + (1 − R²_line)·r²_partial (= R²_parabola)</div></div>
    <div class="stat"><div class="v">${f(F, 3)} · p = ${fp(pF)}</div><div class="l">F-test of H₀: c = 0 (df 1, ${n - 3})</div></div>`;
  $("rg-reading").innerHTML = REG_READ[$("rg-ds").value]?.({ L, Q, r, pF, c }) ?? "";
}

const REG_READ = {
  synthetic: ({ L, Q, r, pF }) => `With curvature c = ${$("rg-c").value} on a ${$("rg-range").value === "sym" ? "symmetric" : "shifted"} range: the line captures ${f(100 * L.R2, 1)}% of the
    variance, the parabola ${f(100 * Q.R2, 1)}%. ${$("rg-range").value === "sym" ? "On a symmetric range x and x² are uncorrelated, so the curvature is invisible to r" : "On a range of positive x, x and x² are strongly correlated (both increase), so a straight line already absorbs part of the curvature"}. Set c = 0: the F-test
    no longer rejects and R²_parabola ≈ r², but still slightly larger.`,
  square: ({ L, Q }) => `r ≈ 0 and the line explains ${f(100 * L.R2, 1)}% of the variance, but the parabola explains ${f(100 * Q.R2, 1)}%: the relation is strong and purely quadratic, the
    dataset of HW8 §5 seen with the right model.`,
  ansII: ({ L, Q }) => `Anscombe's set II lies exactly on a parabola: R² jumps from ${f(L.R2, 3)} to ${f(Q.R2, 6)}. The same r = 0.816 that described four very different datasets in HW8
    is here simply the wrong model.`,
  galton: ({ pF }) => `No curvature in the father–son relation: the F-test gives p = ${fp(pF)}, the parabola's R² exceeds r² only by the tiny amount that any extra parameter
    buys on noise, and the adjusted R² does not improve.`,
};

function drawFits(D, L, Q) {
  const box = $("rg-plot"), W = 680, H = 400, m = { l: 56, r: 14, t: 12, b: 44 };
  box.innerHTML = "";
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Data with the fitted line and parabola" }, box);
  const pad = (lo, hi) => { const s = hi - lo || 1; return [lo - 0.06 * s, hi + 0.06 * s]; };
  const [x0, x1] = pad(Math.min(...D.x), Math.max(...D.x)), [y0, y1] = pad(Math.min(...D.y), Math.max(...D.y));
  const iw = W - m.l - m.r, ih = H - m.t - m.b, X = (v) => m.l + ((v - x0) / (x1 - x0)) * iw, Y = (v) => m.t + ih - ((v - y0) / (y1 - y0)) * ih;
  const defs = el("defs", {}, svg), cp = el("clipPath", { id: "rgclip" }, defs); el("rect", { x: m.l, y: m.t, width: iw, height: ih }, cp);
  for (const t of niceTicks(y0, y1)) { el("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), stroke: "var(--grid)" }, svg); el("text", { x: m.l - 6, y: Y(t) + 4, "text-anchor": "end", "font-size": 11 }, svg).textContent = t; }
  for (const t of niceTicks(x0, x1)) { el("line", { x1: X(t), x2: X(t), y1: m.t, y2: m.t + ih, stroke: "var(--grid)" }, svg); el("text", { x: X(t), y: m.t + ih + 16, "text-anchor": "middle", "font-size": 11 }, svg).textContent = t; }
  el("text", { x: m.l + iw / 2, y: H - 6, "text-anchor": "middle", "font-size": 12 }, svg).textContent = D.xl;
  el("text", { x: 14, y: m.t + ih / 2, "text-anchor": "middle", "font-size": 12, transform: `rotate(-90 14 ${m.t + ih / 2})` }, svg).textContent = D.yl;
  const g = el("g", { "clip-path": "url(#rgclip)" }, svg);
  D.x.forEach((xv, i) => el("circle", { cx: X(xv), cy: Y(D.y[i]), r: D.x.length > 300 ? 2.4 : 3.6, fill: "var(--s2)", opacity: 0.65 }, g));
  el("line", { x1: X(x0), y1: Y(L.fit(x0)), x2: X(x1), y2: Y(L.fit(x1)), stroke: "var(--s4)", "stroke-width": 2.2, "stroke-dasharray": "7 5" }, g);
  let d = ""; for (let i = 0; i <= 200; i++) { const xv = x0 + ((x1 - x0) * i) / 200; d += `${i ? "L" : "M"}${X(xv).toFixed(1)},${Y(Q.fit(xv)).toFixed(1)}`; }
  el("path", { d, fill: "none", stroke: "var(--s1)", "stroke-width": 2.6 }, g);
  const lg = document.createElement("div"); lg.className = "legend";
  lg.innerHTML = `<span><i style="border-top:3px dashed var(--s4)"></i>least-squares line</span><span><i style="border-top:3px solid var(--s1)"></i>least-squares parabola</span>`;
  box.appendChild(lg);
}

// =============================================================================
// Exercise 1.B — Cauchy–Schwarz and Hölder
// =============================================================================
function inequalities() {
  const parse = (s) => s.split(/[\s,;]+/).filter(Boolean).map(Number);
  const x = parse($("cs-x").value), y = parse($("cs-y").value);
  if (x.length !== y.length || !x.length || x.some((v) => !isFinite(v)) || y.some((v) => !isFinite(v))) { $("cs-out").innerHTML = `<p class="bad">Enter two vectors of the same length.</p>`; return; }
  const dot = x.reduce((s, v, i) => s + v * y[i], 0), nx = Math.hypot(...x), ny = Math.hypot(...y);
  const p = +$("cs-p").value, q = p / (p - 1);
  const lhs = x.reduce((s, v, i) => s + Math.abs(v * y[i]), 0);
  const np = Math.pow(x.reduce((s, v) => s + Math.abs(v) ** p, 0), 1 / p), nq = Math.pow(y.reduce((s, v) => s + Math.abs(v) ** q, 0), 1 / q);
  $("cs-out").innerHTML = `<div class="table-wrap"><table>
    <tr><th>Cauchy–Schwarz</th><td class="mono">|x·y| = ${f(Math.abs(dot))}</td><td>≤</td><td class="mono">‖x‖·‖y‖ = ${f(nx)} × ${f(ny)} = ${f(nx * ny)}</td>
      <td>ratio ${f(Math.abs(dot) / (nx * ny), 6)} = |cos θ|</td></tr>
    <tr><th>Hölder, p = ${p}, q = ${f(q, 3)}</th><td class="mono">Σ|xᵢyᵢ| = ${f(lhs)}</td><td>≤</td><td class="mono">‖x‖_p·‖y‖_q = ${f(np)} × ${f(nq)} = ${f(np * nq)}</td>
      <td>ratio ${f(lhs / (np * nq), 6)}</td></tr></table></div>`;
  // the quadratic p(t) = ‖x − t·y‖² used in the proof
  const tStar = dot / (ny * ny), span = Math.max(1, Math.abs(tStar) * 1.5) + 1;
  const pts = []; for (let i = 0; i <= 200; i++) { const t = tStar - span + (2 * span * i) / 200; pts.push([t, nx * nx - 2 * t * dot + t * t * ny * ny]); }
  const minV = nx * nx - (dot * dot) / (ny * ny), yMax = Math.max(...pts.map((p) => p[1]));
  lineChart($("cs-chart"), [
    { name: "p(t) = ‖x − t·y‖² = ‖x‖² − 2t(x·y) + t²‖y‖² ≥ 0", color: C[1], pts },
    { name: `minimum at t* = (x·y)/‖y‖² = ${f(tStar, 3)}: value ‖x‖² − (x·y)²/‖y‖² = ${f(minV, 4)} ≥ 0`, color: C[0], dots: true, noLine: true, pts: [[tStar, minV]] },
  ], { xMin: tStar - span, xMax: tStar + span, yMin: 0, yMax, xTicks: niceTicks(tStar - span, tStar + span), yTicks: niceTicks(0, yMax), xFmt: String, yFmt: String, xTitle: "t", yTitle: "p(t)", H: 250 });
  // random check
  const rng = makeRng(5); let worstCS = 0, worstH = 0;
  for (let k = 0; k < 20000; k++) {
    const n = 2 + Math.floor(rng() * 9), a = [], b = [];
    for (let i = 0; i < n; i++) { a.push(normal(rng)); b.push(normal(rng)); }
    const d = Math.abs(a.reduce((s, v, i) => s + v * b[i], 0)) / (Math.hypot(...a) * Math.hypot(...b));
    const h = a.reduce((s, v, i) => s + Math.abs(v * b[i]), 0) / (Math.pow(a.reduce((s, v) => s + Math.abs(v) ** p, 0), 1 / p) * Math.pow(b.reduce((s, v) => s + Math.abs(v) ** q, 0), 1 / q));
    worstCS = Math.max(worstCS, d); worstH = Math.max(worstH, h);
  }
  $("cs-random").textContent = `20,000 random pairs of vectors (dimension 2–10): largest ratio |x·y|/(‖x‖‖y‖) = 1 − ${(1 - worstCS).toExponential(2)}, largest Hölder ratio (p = ${p}) = 1 − ${(1 - worstH).toExponential(2)}: close to 1 for nearly parallel vectors, never above.`;
}

// =============================================================================
// Boot
// =============================================================================
$("pp-run").onclick = poissonRun;
for (const id of ["pp-lambda", "pp-m", "pp-method"]) $(id).onchange = poissonRun;
for (const id of ["rg-ds", "rg-n", "rg-range", "rg-seed", "rg-x", "rg-y"]) $(id).addEventListener("change", regressionRun);
for (const id of ["rg-c", "rg-noise"]) $(id).addEventListener("input", () => { $(`${id}-v`).textContent = $(id).value; regressionRun(); });
$("rg-run").onclick = regressionRun;
$("rg-csv").value = `day,alerts\n1,12\n2,15\n3,21\n4,24\n5,31\n6,36\n7,47\n8,52\n9,63\n10,71\n11,84\n12,93`;
for (const id of ["cs-x", "cs-y"]) $(id).addEventListener("input", inequalities);
$("cs-p").addEventListener("change", inequalities);
inequalities();
regressionRun().then(poissonRun).catch((e) => console.error(e));
