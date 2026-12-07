// =============================================================================
// poisson.js — Simulating a Poisson process of rate λ WITHOUT assuming the result
// HMWK 9 — Statistics (Sapienza, MSc Cybersecurity, A.A. 2026/27)
//
// Generating exponential interarrival times and then "discovering" that they are
// exponential would be circular. We simulate from the DEFINITION instead:
//
//  (A) Definition / Bernoulli slots. Split [0, T] into slots of width Δ; in each
//      slot an arrival occurs independently with probability λΔ (independent and
//      stationary increments, P(one arrival in dt) = λ dt, no double arrivals).
//      As Δ → 0 this converges to the Poisson process.
//  (B) Order statistics. Draw N(T) ~ Poisson(λT) (by inversion of its CDF), then
//      place the N(T) arrivals as sorted independent Uniform(0, T) points. This
//      uses the conditional-uniformity theorem proved on the page.
// Neither construction draws exponential random variables.
// =============================================================================

import { makeRng } from "../../hw3/js/rng.js";

/** Poisson(μ) by inversion of the CDF (sequential search). */
function poissonDraw(mu, rng) {
  let k = 0, p = Math.exp(-mu), F = p;
  const u = rng();
  while (u > F && k < 10000) { k++; p *= mu / k; F += p; }
  return k;
}

/** Returns m replications: each an array of arrival times in [0, T]. */
export async function simulate({ lambda, T, m, method, dtFactor = 0.001, seed, onProgress }) {
  const rng = makeRng(seed), paths = [];
  if (method === "slots") {
    const dt = dtFactor / lambda, nSlots = Math.ceil(T / dt), p = lambda * dt;
    for (let j = 0; j < m; j++) {
      const arr = [];
      for (let s = 0; s < nSlots; s++) if (rng() < p) arr.push((s + 0.5) * dt);   // arrival at the slot centre
      paths.push(arr);
      if (j % 50 === 49) { onProgress?.((j + 1) / m); await new Promise((r) => setTimeout(r, 0)); }
    }
    return { paths, dt, nSlots };
  }
  for (let j = 0; j < m; j++) {
    const n = poissonDraw(lambda * T, rng), arr = new Array(n);
    for (let i = 0; i < n; i++) arr[i] = T * rng();
    arr.sort((a, b) => a - b);
    paths.push(arr);
    if (j % 200 === 199) { onProgress?.((j + 1) / m); await new Promise((r) => setTimeout(r, 0)); }
  }
  return { paths };
}

// ---- theoretical laws -----------------------------------------------------------
const lnFact = (n) => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; };
export const expPdf = (t, l) => (t < 0 ? 0 : l * Math.exp(-l * t));
export const expCdf = (t, l) => (t < 0 ? 0 : 1 - Math.exp(-l * t));
/** Erlang(k, λ) = Gamma(k, λ): density of the k-th arrival time Sₖ. */
export const erlangPdf = (t, k, l) => (t <= 0 ? 0 : Math.exp(k * Math.log(l) + (k - 1) * Math.log(t) - l * t - lnFact(k - 1)));
/** P(Sₖ ≤ t) = P(N(t) ≥ k) = 1 − Σ_{j<k} e^{−λt}(λt)^j/j! */
export function erlangCdf(t, k, l) {
  if (t <= 0) return 0;
  let term = Math.exp(-l * t), s = term;
  for (let j = 1; j < k; j++) { term *= (l * t) / j; s += term; }
  return 1 - s;
}
export const poissonPmf = (n, mu) => Math.exp(-mu + n * Math.log(mu) - lnFact(n));

// ---- empirical summaries --------------------------------------------------------
/** Interarrival times Tₖ = Sₖ − Sₖ₋₁ (S₀ = 0) of complete gaps only (Sₖ ≤ T). */
export function interarrivals(paths, k = null) {
  const out = [];
  for (const a of paths) {
    if (k === null) { for (let i = 0; i < a.length; i++) out.push(a[i] - (i ? a[i - 1] : 0)); }
    else if (a.length >= k) out.push(a[k - 1] - (k > 1 ? a[k - 2] : 0));
  }
  return out;
}

/**
 * k-th arrival times Sₖ. A path with fewer than k arrivals in [0, T] has Sₖ > T
 * (censored): we return the observed values and the censored count, and compare
 * with the theoretical law restricted to [0, T].
 */
export function arrivalTimes(paths, k) {
  const obs = []; let censored = 0;
  for (const a of paths) { if (a.length >= k) obs.push(a[k - 1]); else censored++; }
  return { obs, censored };
}

/** One-sample KS distance between a sample and a CDF, plus the asymptotic p-value. */
export function ks(sample, cdf) {
  const a = Float64Array.from(sample).sort(), n = a.length;
  let D = 0;
  for (let i = 0; i < n; i++) { const F = cdf(a[i]); D = Math.max(D, (i + 1) / n - F, F - i / n); }
  const x = (Math.sqrt(n) + 0.12 + 0.11 / Math.sqrt(n)) * D;                    // Stephens' correction
  let p = 0; for (let j = 1; j <= 100; j++) p += 2 * (j % 2 ? 1 : -1) * Math.exp(-2 * j * j * x * x);
  return { D, p: Math.min(1, Math.max(0, p)), n };
}

export const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
export const variance = (a) => { const m = mean(a); return a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1); };
export function corr(a, b) {
  const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return sab / Math.sqrt(saa * sbb);
}
