// =============================================================================
// app.js — HW8 page logic
// =============================================================================

import { regression, pearson } from "./regression.js";
import { makeRng } from "../../hw3/js/rng.js";
import { histogram, lineChart } from "../../hw3/js/charts4.js";
import { el } from "../../hw1/js/charts.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const f = (v, d = 4) => (!isFinite(v) ? "—" : Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : v.toFixed(d));
const sgn = (v, d = 4) => (v >= 0 ? `+ ${f(v, d)}` : `− ${f(-v, d)}`);
const normal = (rng) => { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };

// -----------------------------------------------------------------------------
// Data
// -----------------------------------------------------------------------------
function parseCSV(text) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ";" : ",";
  const split = (l) => l.split(sep).map((v) => v.trim().replace(/^"(.*)"$/, "$1"));
  const header = split(lines[0]);
  return { header, records: lines.slice(1).map((l) => { const v = split(l); return Object.fromEntries(header.map((h, i) => [h, v[i] ?? ""])); }) };
}
const cache = {};
const load = async (file) => (cache[file] ??= parseCSV(await (await fetch(`data/${file}`)).text()));

const NSL_PAIRS = {
  "serror_rate|srv_serror_rate": "SYN-error rate to the same host vs to the same service (redundant features)",
  "count|srv_count": "connections to the same host vs to the same service, last 2 s",
  "same_srv_rate|serror_rate": "share of connections to the same service vs SYN-error rate",
  "src_bytes|dst_bytes": "bytes sent vs bytes received (heavy-tailed)",
};

const DATASETS = {
  galton: { label: "Galton (1886) — father's height vs son's height" },
  anscombe: { label: "Anscombe's quartet — four datasets, one regression line" },
  nsl: { label: "NSL-KDD — two numeric features of network connections" },
  normal: { label: "Synthetic — bivariate normal with chosen correlation ρ" },
  square: { label: "Synthetic — Y = X² + noise: dependent but uncorrelated" },
  custom: { label: "Your data — paste a CSV" },
};

async function getData() {
  const key = $("ds").value;
  for (const id of ["opt-ans", "opt-nsl", "opt-synth", "opt-rho", "opt-custom"]) $(id).hidden = true;
  if (key === "galton") {
    const d = await load("galton-father-son.csv");
    return { x: d.records.map((r) => +r.father_height_in), y: d.records.map((r) => +r.son_height_in), xl: "father's height (in)", yl: "son's height (in)" };
  }
  if (key === "anscombe") {
    $("opt-ans").hidden = false;
    const d = await load("anscombe.csv"), s = $("ans-set").value, rows = d.records.filter((r) => r.set === s);
    return { x: rows.map((r) => +r.x), y: rows.map((r) => +r.y), xl: `x (set ${s})`, yl: `y (set ${s})` };
  }
  if (key === "nsl") {
    $("opt-nsl").hidden = false;
    const d = await load("nsl-kdd-numeric-2000.csv"), [xk, yk] = $("nsl-pair").value.split("|");
    return { x: d.records.map((r) => +r[xk]), y: d.records.map((r) => +r[yk]), xl: xk, yl: yk };
  }
  if (key === "normal" || key === "square") {
    $("opt-synth").hidden = false; $("opt-rho").hidden = key !== "normal";
    const n = +$("syn-n").value, rho = +$("syn-rho").value, rng = makeRng(+$("syn-seed").value || 1);
    const x = [], y = [];
    for (let i = 0; i < n; i++) {
      if (key === "normal") { const z1 = normal(rng), z2 = normal(rng); x.push(z1); y.push(rho * z1 + Math.sqrt(1 - rho * rho) * z2); }
      else { const u = 4 * rng() - 2; x.push(u); y.push(u * u + 0.3 * normal(rng)); }
    }
    return { x, y, xl: "X", yl: key === "normal" ? "Y" : "Y = X² + noise" };
  }
  $("opt-custom").hidden = false;
  const d = parseCSV($("custom-csv").value);
  fillCols(d.header);
  const xk = $("custom-x").value, yk = $("custom-y").value;
  const pairs = d.records.map((r) => [parseFloat(r[xk]), parseFloat(r[yk])]).filter(([a, b]) => isFinite(a) && isFinite(b));
  return { x: pairs.map((p) => p[0]), y: pairs.map((p) => p[1]), xl: xk, yl: yk };
}

function fillCols(header) {
  for (const id of ["custom-x", "custom-y"]) {
    const sel = $(id);
    if ([...sel.options].map((o) => o.value).join() === header.join()) continue;
    sel.innerHTML = header.map((h) => `<option>${esc(h)}</option>`).join("");
  }
  if ($("custom-x").value === $("custom-y").value && header.length > 1) { $("custom-x").value = header[header.length - 2]; $("custom-y").value = header[header.length - 1]; }
}

// -----------------------------------------------------------------------------
// Scatter plot with both regression lines
// -----------------------------------------------------------------------------
function niceTicks(a, b, k = 5) {
  const raw = (b - a) / k, mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw);
  const out = []; for (let t = Math.ceil(a / step) * step; t <= b + 1e-9; t += step) out.push(+t.toPrecision(10));
  return out;
}

function scatter(D, R) {
  const box = $("scatter"), W = 680, H = 440, m = { l: 58, r: 14, t: 12, b: 44 };
  box.innerHTML = "";
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Scatter plot with the two regression lines" }, box);
  const pad = (lo, hi) => { const s = hi - lo || 1; return [lo - 0.06 * s, hi + 0.06 * s]; };
  const [x0, x1] = pad(Math.min(...D.x), Math.max(...D.x)), [y0, y1] = pad(Math.min(...D.y), Math.max(...D.y));
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const X = (v) => m.l + ((v - x0) / (x1 - x0)) * iw, Y = (v) => m.t + ih - ((v - y0) / (y1 - y0)) * ih;
  const defs = el("defs", {}, svg), cp = el("clipPath", { id: "plot" }, defs);
  el("rect", { x: m.l, y: m.t, width: iw, height: ih }, cp);
  for (const t of niceTicks(y0, y1)) {
    el("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), stroke: "var(--grid)" }, svg);
    el("text", { x: m.l - 6, y: Y(t) + 4, "text-anchor": "end", "font-size": 11 }, svg).textContent = t;
  }
  for (const t of niceTicks(x0, x1)) {
    el("line", { x1: X(t), x2: X(t), y1: m.t, y2: m.t + ih, stroke: "var(--grid)" }, svg);
    el("text", { x: X(t), y: m.t + ih + 16, "text-anchor": "middle", "font-size": 11 }, svg).textContent = t;
  }
  el("text", { x: m.l + iw / 2, y: H - 6, "text-anchor": "middle", "font-size": 12 }, svg).textContent = D.xl;
  el("text", { x: 14, y: m.t + ih / 2, "text-anchor": "middle", "font-size": 12, transform: `rotate(-90 14 ${m.t + ih / 2})` }, svg).textContent = D.yl;
  const g = el("g", { "clip-path": "url(#plot)" }, svg);
  const showRes = $("show-res").checked && D.x.length <= 600;
  const rad = D.x.length > 800 ? 2 : D.x.length > 200 ? 2.8 : 4;
  D.x.forEach((xv, i) => {
    if (showRes) el("line", { x1: X(xv), x2: X(xv), y1: Y(D.y[i]), y2: Y(R.a + R.b * xv), stroke: "var(--s1)", "stroke-width": 0.8, opacity: 0.5 }, g);
    el("circle", { cx: X(xv), cy: Y(D.y[i]), r: rad, fill: "var(--s2)", opacity: D.x.length > 800 ? 0.4 : 0.7 }, g);
  });
  // Y on X: y = a + b x  (solid);  X on Y: x = a' + b' y  ⇔  y = (x − a')/b'  (dashed)
  el("line", { x1: X(x0), y1: Y(R.a + R.b * x0), x2: X(x1), y2: Y(R.a + R.b * x1), stroke: "var(--s1)", "stroke-width": 2.4 }, g);
  if (Math.abs(R.b2) > 1e-12) el("line", { x1: X(x0), y1: Y((x0 - R.a2) / R.b2), x2: X(x1), y2: Y((x1 - R.a2) / R.b2), stroke: "var(--s3)", "stroke-width": 2.4, "stroke-dasharray": "7 5" }, g);
  else el("line", { x1: X(R.mx), y1: m.t, x2: X(R.mx), y2: m.t + ih, stroke: "var(--s3)", "stroke-width": 2.4, "stroke-dasharray": "7 5" }, g);
  el("circle", { cx: X(R.mx), cy: Y(R.my), r: 6, fill: "none", stroke: "var(--text)", "stroke-width": 2 }, g);
  const lg = document.createElement("div");
  lg.className = "legend";
  lg.innerHTML = `<span><i style="border-top:3px solid var(--s1)"></i>regression of Y on X: ŷ = a + b·x</span>
    <span><i style="border-top:3px dashed var(--s3)"></i>regression of X on Y: x̂ = a′ + b′·y</span><span>○ point of means (x̄, ȳ)</span>
    ${showRes ? `<span><i style="border-top:2px solid var(--s1);opacity:.5"></i>vertical residuals (minimised by Y on X)</span>` : ""}`;
  box.appendChild(lg);
}

// -----------------------------------------------------------------------------
// Results
// -----------------------------------------------------------------------------
let current = null;

async function run() {
  const D = await getData();
  if (D.x.length < 3) { $("results").innerHTML = `<p class="bad">At least 3 numeric pairs are needed.</p>`; return; }
  const R = regression(D.x, D.y);
  current = { D, R };
  scatter(D, R);
  $("stats").innerHTML = `
    <div class="stat"><div class="v">${R.n.toLocaleString("en")}</div><div class="l">n (pairs)</div></div>
    <div class="stat"><div class="v">${f(R.mx, 3)} / ${f(R.my, 3)}</div><div class="l">x̄ / ȳ</div></div>
    <div class="stat"><div class="v">${f(R.sdx, 3)} / ${f(R.sdy, 3)}</div><div class="l">sₓ / s_y (sample SDs)</div></div>
    <div class="stat"><div class="v">${f(R.cov, 4)}</div><div class="l">covariance sₓᵧ = Sxy/(n−1)</div></div>
    <div class="stat"><div class="v">${f(R.r, 4)}</div><div class="l"><b>Pearson r</b> = Sxy/√(Sxx·Syy)</div></div>
    <div class="stat"><div class="v">${f(R.spearman, 4)}</div><div class="l">Spearman ρₛ (ranks)</div></div>
    <div class="stat"><div class="v">${f(R.R2, 4)}</div><div class="l">R² = SSR/SST (= r²)</div></div>
    <div class="stat"><div class="v">${R.p < 1e-4 ? R.p.toExponential(2) : f(R.p, 4)}</div><div class="l">p-value of H₀: ρ = 0 (t = ${f(R.t, 2)}, df ${R.df})</div></div>
    ${R.influence ? `<div class="stat"><div class="v">${R.influence.undefinedR ? "undefined" : f(R.influence.r, 4)}</div><div class="l">${R.influence.undefinedR ? "r after removing one point: the other values of one variable are all equal, so the whole correlation comes from that point" : "r without the single most influential point"} (x = ${f(R.influence.x, 2)}, y = ${f(R.influence.y, 2)})</div></div>` : ""}`;
  $("lines").innerHTML = `
    <tr><td><b>Y on X</b> (predict y from x)</td><td class="mono">b = Sxy/Sxx = ${f(R.Sxy, 3)} / ${f(R.Sxx, 3)} = <b>${f(R.b)}</b></td>
      <td class="mono">a = ȳ − b·x̄ = <b>${f(R.a)}</b></td><td class="mono">ŷ = ${f(R.a)} ${sgn(R.b)}·x</td></tr>
    <tr><td><b>X on Y</b> (predict x from y)</td><td class="mono">b′ = Sxy/Syy = ${f(R.Sxy, 3)} / ${f(R.Syy, 3)} = <b>${f(R.b2)}</b></td>
      <td class="mono">a′ = x̄ − b′·ȳ = <b>${f(R.a2)}</b></td><td class="mono">x̂ = ${f(R.a2)} ${sgn(R.b2)}·y</td></tr>`;
  const ok = Math.abs(R.geo - R.r) < 1e-10 * Math.max(1, Math.abs(R.r));
  $("verify").innerHTML = `
    <tr><td>b · b′</td><td class="mono">${f(R.b, 6)} × ${f(R.b2, 6)} = <b>${f(R.prod, 8)}</b></td></tr>
    <tr><td>r²</td><td class="mono">${f(R.r, 6)}² = <b>${f(R.r * R.r, 8)}</b></td></tr>
    <tr><td>sign(Sxy) · √(b · b′)</td><td class="mono"><b>${f(R.geo, 8)}</b></td></tr>
    <tr><td>Pearson r (definition)</td><td class="mono"><b>${f(R.r, 8)}</b></td></tr>
    <tr><td>r as mean product of z-scores</td><td class="mono">(1/n) Σ zₓ·z_y = <b>${f(R.rZ, 8)}</b></td></tr>
    <tr><td>Result</td><td><b class="${ok ? "ok" : "bad"}">${ok ? "✓ r equals the geometric mean of the two regression slopes" : "✗"}</b>
      <span class="muted">(|difference| = ${Math.abs(R.geo - R.r).toExponential(1)}, rounding only)</span></td></tr>`;
  $("decomp").innerHTML = `SST = Σ(yᵢ − ȳ)² = ${f(R.SST, 3)} = SSR ${f(R.SSR, 3)} (explained by the line) + SSE ${f(R.SSE, 3)} (residual)
    → R² = ${f(R.R2, 4)}: the line explains ${(100 * R.R2).toFixed(1)}% of the variance of y.`;
  $("reading").innerHTML = READINGS[$("ds").value]?.(R) ?? "";
}

const READINGS = {
  galton: (R) => `<b>Regression to the mean.</b> The slope of sons on fathers is ${f(R.b, 2)} &lt; 1: a father 3 inches above the average has, on average, a son only
    ${f(3 * R.b, 2)} inches above it. Galton called this “regression towards mediocrity”, and the word stayed. In standard units the slope is exactly r = ${f(R.r, 2)}:
    whenever |r| &lt; 1, predictions are pulled towards the mean. It works in both directions — the regression of fathers on sons also has slope ${f(R.b2, 2)} &lt; 1 —
    so it is a statistical effect of imperfect correlation, not a biological force making the population more uniform.`,
  anscombe: () => `<b>Same numbers, different data.</b> The four sets have the same means, variances, r ≈ 0.816 and line ŷ ≈ 3 + 0.5x to two decimals, but only set I looks
    like a linear relation with noise. Set II is a curve, set III is a perfect line spoiled by one outlier, set IV has no relation except one extreme point that creates
    the whole correlation. Spearman's rank correlation (0.82, 0.69, 0.99, 0.50) already tells them apart. Always plot the data.`,
  nsl: (R) => `${NSL_PAIRS[$("nsl-pair").value]}. ${Math.abs(R.r) > 0.95 ? `With |r| = ${f(Math.abs(R.r), 3)} the two features carry almost the same information: for a detection
    model one of them is <b>redundant</b> (keeping both adds no information and can make linear models unstable).` : ""}
    ${R.influence && Math.abs(R.influence.delta) > 0.2 ? `<b>Fragile correlation:</b> removing a single connection (${f(R.influence.x, 0)} bytes sent, ${f(R.influence.y, 0)} received)
    changes r from ${f(R.r, 3)} to ${f(R.influence.r, 3)}. One extreme transfer creates the whole Pearson correlation — typical of heavy-tailed traffic volumes. Spearman's
    ${f(R.spearman, 2)} measures something else: many connections exchange zero bytes in both directions, so the ranks agree. Use rank correlation, a log scale and
    an influence check for such data.` : ""}`,
  normal: (R) => `For a bivariate normal the sample r estimates ρ = ${$("syn-rho").value} with error of order (1 − ρ²)/√n. Try ρ = 0: both lines become nearly perpendicular
    (horizontal and vertical); try ρ = ±0.99: they almost coincide. Only when |r| = 1 do the two regression lines coincide.`,
  square: (R) => `Y is a function of X, so the two are completely <b>dependent</b>, yet r = ${f(R.r, 3)} ≈ 0 and the regression line is flat: correlation measures only
  <i>linear</i> association. This is the counterexample of §5: uncorrelated does not imply independent.`,
  custom: () => "",
};

// -----------------------------------------------------------------------------
// §5 independence ⇒ uncorrelated: simulation of r for independent samples
// -----------------------------------------------------------------------------
async function independenceSim() {
  const n = +$("ind-n").value, B = 3000, rng = makeRng(17);
  $("ind-run").disabled = true;
  const rs = new Float64Array(B), x = new Float64Array(n), y = new Float64Array(n);
  for (let b = 0; b < B; b++) {
    for (let i = 0; i < n; i++) { x[i] = normal(rng); y[i] = -Math.log(1 - rng()); }   // X normal, Y exponential, drawn separately: independent
    rs[b] = pearson(x, y);
    if (b % 500 === 499) await new Promise((r) => setTimeout(r, 0));
  }
  const sd = Math.sqrt(rs.reduce((s, v) => s + v * v, 0) / B), mean = rs.reduce((s, v) => s + v, 0) / B;
  const se = 1 / Math.sqrt(n - 1), lim = Math.min(1, 4.5 * se);
  const edges = []; const w = (2 * lim) / 50; for (let e = -lim; e <= lim + w; e += w) edges.push(e);
  histogram($("ind-chart"), rs, { edges, curve: (r) => Math.exp(-0.5 * (r / se) ** 2) / (se * Math.sqrt(2 * Math.PI)), W: 680, H: 230, color: "var(--s4)",
    title: `${B.toLocaleString("en")} samples of n = ${n} independent pairs · dashed: N(0, 1/(n−1))`, xTicks: [-lim, -lim / 2, 0, lim / 2, lim].map((v) => +v.toFixed(2)) });
  let out = 0; for (const r of rs) if (Math.abs(r) > 1.96 * se) out++;
  $("ind-stats").innerHTML = `
    <div class="stat"><div class="v">${f(mean, 4)}</div><div class="l">mean of r (theory 0)</div></div>
    <div class="stat"><div class="v">${f(sd, 4)}</div><div class="l">SD of r (≈ 1/√(n−1) = ${f(se, 4)})</div></div>
    <div class="stat"><div class="v">${(100 * out / B).toFixed(1)}%</div><div class="l">samples with |r| &gt; 1.96/√(n−1) (≈ 5%)</div></div>`;
  $("ind-run").disabled = false;
}

function counterexampleTable() {
  // X uniform on {−1, 0, 1}, Y = X²: exact joint distribution
  $("cx-table").innerHTML = `<thead><tr><th>X \\ Y</th><th>Y = 0</th><th>Y = 1</th><th>P(X = x)</th></tr></thead><tbody>
    <tr><td>X = −1</td><td>0</td><td>1/3</td><td>1/3</td></tr>
    <tr><td>X = 0</td><td>1/3</td><td>0</td><td>1/3</td></tr>
    <tr><td>X = 1</td><td>0</td><td>1/3</td><td>1/3</td></tr>
    <tr class="final"><td>P(Y = y)</td><td>1/3</td><td>2/3</td><td>1</td></tr></tbody>`;
}

// -----------------------------------------------------------------------------
// Boot
// -----------------------------------------------------------------------------
Object.entries(DATASETS).forEach(([k, d]) => $("ds").add(new Option(d.label, k)));
Object.entries(NSL_PAIRS).forEach(([k, l]) => $("nsl-pair").add(new Option(`${k.replace("|", " vs ")}`, k)));
$("custom-csv").value = `host,open_ports,vulnerabilities
web-01,12,9
web-02,10,7
db-01,4,2
db-02,5,4
mail-01,8,6
vpn-01,3,1
dev-01,15,13
dev-02,14,10
backup-01,2,2
print-01,6,3`;
for (const id of ["ds", "ans-set", "nsl-pair", "syn-n", "syn-rho", "syn-seed", "custom-x", "custom-y", "show-res"]) $(id).addEventListener("change", run);
$("syn-rho").addEventListener("input", () => { $("syn-rho-v").textContent = $("syn-rho").value; });
$("custom-run").onclick = run;
$("ind-run").onclick = independenceSim;
$("ind-n").onchange = independenceSim;
counterexampleTable();
run().then(independenceSim).catch((e) => { console.error(e); $("results").insertAdjacentHTML("afterbegin", `<p class="bad">Error: ${esc(e.message)}</p>`); });
