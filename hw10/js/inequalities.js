// =============================================================================
// inequalities.js — Markov and Chebyshev bounds against exact tails
// HMWK 10 — Statistics (Sapienza, MSc Cybersecurity, A.A. 2026/27)
//
// Each distribution provides: mean, sd, nonneg (Markov needs X ≥ 0), the exact
// upper tail P(X ≥ a), the exact two-sided deviation P(|X − μ| ≥ kσ), a sampler.
// =============================================================================

import { phiHybrid } from "../../hw5/js/normal.js";

const Q = (x) => phiHybrid(-x).value;            // standard normal upper tail, accurate far out (HW5)
const gauss = (rng) => { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };
const poisCdf = (c, l) => { if (c < 0) return 0; let p = Math.exp(-l), F = p; for (let j = 1; j <= c; j++) { p *= l / j; F += p; } return Math.min(F, 1); };
const poisSf = (c, l) => { // P(X ≥ c), summed directly in the tail (no 1 − F cancellation)
  if (c <= 0) return 1; if (c < l + 1) return 1 - poisCdf(c - 1, l);
  let lp = -l, j = 0; for (j = 1; j <= c; j++) lp += Math.log(l / j);
  let p = Math.exp(lp), s = 0; for (let i = c; i < c + 2000 && p > 0; i++) { s += p; p *= l / (i + 1); } return s;
};

export const DISTS = {
  exp: { name: "Exponential(1) — e.g. waiting time between events", mean: 1, sd: 1, nonneg: true,
    tail: (a) => (a <= 0 ? 1 : Math.exp(-a)),
    dev: (k) => Math.exp(-(1 + k)) + (k < 1 ? 1 - Math.exp(-(1 - k)) : 0),
    sample: (rng) => -Math.log(1 - rng()) },
  pois: { name: "Poisson(4) — e.g. failed logins per minute", mean: 4, sd: 2, nonneg: true,
    tail: (a) => poisSf(Math.ceil(a), 4),
    dev: (k) => poisSf(Math.ceil(4 + 2 * k - 1e-12), 4) + poisCdf(Math.floor(4 - 2 * k + 1e-12), 4),
    sample: (rng) => { let k = 0, p = Math.exp(-4), F = p; const u = rng(); while (u > F) { k++; p *= 4 / k; F += p; } return k; } },
  pareto: { name: "Pareto(α = 3, xₘ = 1) — heavy tail, e.g. transfer sizes", mean: 1.5, sd: Math.sqrt(0.75), nonneg: true,
    tail: (a) => (a <= 1 ? 1 : a ** -3),
    dev: (k) => { const s = Math.sqrt(0.75), hi = 1.5 + k * s, lo = 1.5 - k * s; return (hi <= 1 ? 1 : hi ** -3) + (lo > 1 ? 1 - lo ** -3 : 0); },
    sample: (rng) => (1 - rng()) ** (-1 / 3) },
  unif: { name: "Uniform(0, 1)", mean: 0.5, sd: Math.sqrt(1 / 12), nonneg: true,
    tail: (a) => Math.min(1, Math.max(0, 1 - a)),
    dev: (k) => Math.max(0, 1 - 2 * k * Math.sqrt(1 / 12)),
    sample: (rng) => rng() },
  normal: { name: "Normal(0, 1) — not non-negative: Markov does not apply", mean: 0, sd: 1, nonneg: false,
    tail: (a) => Q(a), dev: (k) => 2 * Q(k), sample: gauss },
  twoPt: { name: "Two-point {0, 4}, P(4) = 1/4 — Markov is tight at a = 4", mean: 1, sd: Math.sqrt(3), nonneg: true,
    tail: (a) => (a <= 0 ? 1 : a <= 4 ? 0.25 : 0),
    dev: (k) => { const s = Math.sqrt(3); return (k * s <= 1 ? 1 : 0) * 0.75 + (k * s <= 3 ? 0.25 : 0); },
    sample: (rng) => (rng() < 0.25 ? 4 : 0) },
  threePt: { name: "Three-point {−3, 0, 3}, P(±3) = 1/18 — Chebyshev is tight at k = 3", mean: 0, sd: 1, nonneg: false,
    tail: (a) => (a <= -3 ? 1 : a <= 0 ? 17 / 18 : a <= 3 ? 1 / 18 : 0),
    dev: (k) => (k <= 0 ? 1 : k <= 3 ? 1 / 9 : 0),
    sample: (rng) => { const u = rng(); return u < 1 / 18 ? -3 : u < 2 / 18 ? 3 : 0; } },
};

export const markov = (mean, a) => Math.min(1, mean / a);
export const chebyshev = (k) => Math.min(1, 1 / (k * k));
export const cantelli = (k) => 1 / (1 + k * k);           // one-sided: P(X − μ ≥ kσ) ≤ 1/(1 + k²)
