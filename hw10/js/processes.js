// =============================================================================
// processes.js — From the HW3 random walk to Brownian motion, Geometric Brownian
// Motion and the Ornstein–Uhlenbeck (mean-reverting) process
// HMWK 10 — Statistics (Sapienza, MSc Cybersecurity, A.A. 2026/27)
//
// HW3 simulated attackers whose score moves by ±1 at each step (Rademacher walk).
// Rescaling time by dt = T/n and space by √dt turns that walk into Brownian
// motion as n → ∞ (Donsker's invariance principle). Here the SAME increments
// ε₁, ε₂, … (either ±1 as in HW3, or standard normal) drive three processes,
// so their trajectories can be compared path by path:
//
//   ABM  X_{k+1} = X_k + σ·√dt·ε                                   dX = σ dW
//   GBM  S_{k+1} = S_k · exp((μ − σ²/2)·dt + σ·√dt·ε)              dS = μS dt + σS dW
//   OU   Y_{k+1} = Y_k·e^{−θdt} + m(1 − e^{−θdt}) + σ·√((1 − e^{−2θdt})/(2θ))·ε
//                                                                  dY = θ(m − Y) dt + σ dW
//
// With Gaussian ε the GBM and OU recursions are the EXACT transition laws (no
// discretisation error); with ±1 they are the walk-driven approximations.
// =============================================================================

import { makeRng } from "../../hw3/js/rng.js";

const gauss = (rng) => { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };

/**
 * simulate({ noise, n, m, T, abm:{x0,sigma}, gbm:{s0,mu,sigma}, ou:{y0,theta,m,sigma}, seed, nTraj, nCheck })
 * Returns, for each process, nTraj stored paths (down-sampled to ≤ 400 points)
 * and the values of all m paths at nCheck + 1 equally spaced checkpoints.
 */
export async function simulate(o) {
  const { noise, n, m, T, abm, gbm, ou, seed, nTraj = 10, nCheck = 40, onProgress } = o;
  const rng = makeRng(seed), dt = T / n, sq = Math.sqrt(dt);
  const step = Math.max(1, Math.floor(n / 400)), every = n / nCheck;
  const times = Array.from({ length: nCheck + 1 }, (_, c) => c * every * dt);
  const mk = () => Array.from({ length: nCheck + 1 }, () => new Float64Array(m));
  const at = { abm: mk(), gbm: mk(), ou: mk() }, paths = { abm: [], gbm: [], ou: [] };
  const gDrift = (gbm.mu - 0.5 * gbm.sigma ** 2) * dt, gVol = gbm.sigma * sq;
  const eT = Math.exp(-ou.theta * dt), oSd = ou.sigma * Math.sqrt((1 - Math.exp(-2 * ou.theta * dt)) / (2 * ou.theta));
  for (let j = 0; j < m; j++) {
    let x = abm.x0, lnS = Math.log(gbm.s0), y = ou.y0, c = 1;
    const keep = j < nTraj ? { abm: [[0, x]], gbm: [[0, gbm.s0]], ou: [[0, y]] } : null;
    at.abm[0][j] = x; at.gbm[0][j] = gbm.s0; at.ou[0][j] = y;
    for (let k = 1; k <= n; k++) {
      const e = noise === "rademacher" ? (rng() < 0.5 ? 1 : -1) : gauss(rng);   // one shock, three processes
      x += abm.sigma * sq * e;
      lnS += gDrift + gVol * e;
      y = y * eT + ou.m * (1 - eT) + oSd * e;
      if (keep && (k % step === 0 || k === n)) { const t = k * dt; keep.abm.push([t, x]); keep.gbm.push([t, Math.exp(lnS)]); keep.ou.push([t, y]); }
      if (k >= c * every - 1e-9 && c <= nCheck) { at.abm[c][j] = x; at.gbm[c][j] = Math.exp(lnS); at.ou[c][j] = y; c++; }
    }
    if (keep) for (const p of ["abm", "gbm", "ou"]) paths[p].push(keep[p]);
    if (j % 200 === 199) { onProgress?.((j + 1) / m); await new Promise((r) => setTimeout(r, 0)); }
  }
  onProgress?.(1);
  return { times, at, paths, dt };
}

// ---- theoretical moments -----------------------------------------------------
export const theory = {
  abm: ({ x0, sigma }, t) => ({ mean: x0, var: sigma * sigma * t }),
  gbm: ({ s0, mu, sigma }, t) => ({ mean: s0 * Math.exp(mu * t), var: s0 * s0 * Math.exp(2 * mu * t) * (Math.exp(sigma * sigma * t) - 1),
    median: s0 * Math.exp((mu - sigma * sigma / 2) * t), lnMean: Math.log(s0) + (mu - sigma * sigma / 2) * t, lnVar: sigma * sigma * t }),
  ou: ({ y0, theta, m, sigma }, t) => ({ mean: m + (y0 - m) * Math.exp(-theta * t), var: (sigma * sigma / (2 * theta)) * (1 - Math.exp(-2 * theta * t)) }),
};

export const mean = (a) => { let s = 0; for (const v of a) s += v; return s / a.length; };
export const variance = (a) => { const mu = mean(a); let s = 0; for (const v of a) s += (v - mu) ** 2; return s / (a.length - 1); };
export function quantile(a, q) { const s = Float64Array.from(a).sort(); const i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); }
