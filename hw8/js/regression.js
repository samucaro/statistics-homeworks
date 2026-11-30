// =============================================================================
// regression.js — Correlation and the two least-squares regression lines
// HMWK 8 — Statistics (Sapienza, MSc Cybersecurity, A.A. 2026/27)
//
//   Sxx = Σ(xᵢ − x̄)²,  Syy = Σ(yᵢ − ȳ)²,  Sxy = Σ(xᵢ − x̄)(yᵢ − ȳ)
//   r = Sxy / √(Sxx·Syy)                                   Pearson correlation
//   Y on X:  ŷ = a + b·x,   b = Sxy/Sxx,  a = ȳ − b·x̄        (minimises Σ vertical² residuals)
//   X on Y:  x̂ = a′ + b′·y, b′ = Sxy/Syy, a′ = x̄ − b′·ȳ      (minimises Σ horizontal² residuals)
//   b·b′ = Sxy²/(Sxx·Syy) = r²   ⇒   r = sign(Sxy)·√(b·b′)  (geometric mean of the two slopes)
// =============================================================================

import { betaCdf } from "../../hw7/js/bayes.js";

export function regression(xs, ys) {
  const n = xs.length;
  // two-pass sums (numerically stable, see HW4)
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let Sxx = 0, Syy = 0, Sxy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; Sxx += dx * dx; Syy += dy * dy; Sxy += dx * dy; }
  const r = Sxy / Math.sqrt(Sxx * Syy);
  const b = Sxy / Sxx, a = my - b * mx;           // Y on X
  const b2 = Sxy / Syy, a2 = mx - b2 * my;        // X on Y
  const prod = b * b2, geo = Math.sign(Sxy) * Math.sqrt(prod);
  // variance decomposition for Y on X:  SST = SSR + SSE,  R² = SSR/SST = r²
  let SSE = 0;
  for (let i = 0; i < n; i++) SSE += (ys[i] - (a + b * xs[i])) ** 2;
  const SST = Syy, SSR = SST - SSE;
  // r as the mean product of standardised values (population SDs)
  const sx = Math.sqrt(Sxx / n), sy = Math.sqrt(Syy / n);
  let zprod = 0;
  for (let i = 0; i < n; i++) zprod += ((xs[i] - mx) / sx) * ((ys[i] - my) / sy);
  // test of H₀: ρ = 0 —  t = r√(n−2)/√(1−r²) ~ t_{n−2};  two-sided p = I_{df/(df+t²)}(df/2, 1/2)
  const df = n - 2, t = (r * Math.sqrt(df)) / Math.sqrt(Math.max(1e-300, 1 - r * r));
  const p = df > 0 ? betaCdf(df / (df + t * t), df / 2, 0.5) : NaN;
  return {
    n, mx, my, Sxx, Syy, Sxy,
    sdx: Math.sqrt(Sxx / (n - 1)), sdy: Math.sqrt(Syy / (n - 1)), cov: Sxy / (n - 1),
    r, a, b, a2, b2, prod, geo, rZ: zprod / n,
    SST, SSE, SSR, R2: SSR / SST, t, df, p,
    spearman: spearman(xs, ys),
    influence: mostInfluential(xs, ys, r),
  };
}

/** Spearman's rank correlation = Pearson correlation of the ranks (ties get average ranks). */
export function spearman(xs, ys) {
  const rank = (v) => {
    const idx = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = new Array(v.length);
    for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1; i = j + 1; }
    return r;
  };
  const rx = rank(xs), ry = rank(ys), n = xs.length;
  const m = (n + 1) / 2;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (rx[i] - m) * (ry[i] - m); sxx += (rx[i] - m) ** 2; syy += (ry[i] - m) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}

/** Pearson r only (fast path for simulations). */
export function pearson(xs, ys) {
  const n = xs.length; let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  return sxy / Math.sqrt(sxx * syy);
}

/**
 * Robustness check: r recomputed without each single point (leave-one-out),
 * reporting the point whose removal changes r the most. Two-pass sums for
 * every removal (O(n²), fine for n ≤ a few thousand) to avoid the
 * cancellation of the one-pass formula (HW4) with large values like byte counts.
 */
export function mostInfluential(xs, ys, r) {
  const n = xs.length;
  if (n > 5000 || n < 4) return null;
  let best = { i: -1, r: r, delta: 0 };
  const x = new Float64Array(n - 1), y = new Float64Array(n - 1);
  for (let i = 0; i < n; i++) {
    let k = 0;
    for (let j = 0; j < n; j++) if (j !== i) { x[k] = xs[j]; y[k] = ys[j]; k++; }
    const ri = pearson(x, y);
    // r undefined after removal (one variable becomes constant): the point carries ALL the correlation
    if (!isFinite(ri)) return { i, r: NaN, delta: Infinity, x: xs[i], y: ys[i], undefinedR: true };
    if (Math.abs(ri - r) > Math.abs(best.delta)) best = { i, r: ri, delta: ri - r, x: xs[i], y: ys[i] };
  }
  return best;
}
