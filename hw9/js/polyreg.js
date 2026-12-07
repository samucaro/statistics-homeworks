// =============================================================================
// polyreg.js — Least-squares parabola y = a + b·x + c·x² and R²
//
// Minimising Q(a,b,c) = Σ (yᵢ − a − b xᵢ − c xᵢ²)² gives the normal equations
//   Σy    = a·n    + b·Σx   + c·Σx²
//   Σxy   = a·Σx   + b·Σx²  + c·Σx³
//   Σx²y  = a·Σx²  + b·Σx³  + c·Σx⁴        i.e. (XᵀX)β = Xᵀy,  X = [1, x, x²]
// Numerical care: with raw x the powers can differ by many orders of magnitude
// (ill-conditioned XᵀX). We solve in standardised u = (x − x̄)/s and convert
// the coefficients back, and use Gaussian elimination with partial pivoting.
// =============================================================================

/** Solves the k×k system A·z = v (Gaussian elimination, partial pivoting). */
export function solve(A, v) {
  const k = v.length, M = A.map((row, i) => [...row, v[i]]);
  for (let c = 0; c < k; c++) {
    let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-14) return null;                                  // singular: x takes < 3 distinct values
    for (let r = c + 1; r < k; r++) { const f = M[r][c] / M[c][c]; for (let j = c; j <= k; j++) M[r][j] -= f * M[c][j]; }
  }
  const z = new Array(k).fill(0);
  for (let r = k - 1; r >= 0; r--) { let s = M[r][k]; for (let j = r + 1; j < k; j++) s -= M[r][j] * z[j]; z[r] = s / M[r][r]; }
  return z;
}

/** Fits a polynomial of degree d (1 = line, 2 = parabola); returns coefficients and fit statistics. */
export function polyfit(xs, ys, d) {
  const n = xs.length, mx = xs.reduce((s, v) => s + v, 0) / n;
  const sx = Math.sqrt(xs.reduce((s, v) => s + (v - mx) ** 2, 0) / n) || 1;
  const u = xs.map((x) => (x - mx) / sx);
  const P = d + 1, A = Array.from({ length: P }, () => new Array(P).fill(0)), v = new Array(P).fill(0);
  for (let i = 0; i < n; i++) {
    const pw = [1]; for (let j = 1; j <= 2 * d; j++) pw.push(pw[j - 1] * u[i]);
    for (let r = 0; r < P; r++) { v[r] += pw[r] * ys[i]; for (let c = 0; c < P; c++) A[r][c] += pw[r + c]; }
  }
  const g = solve(A, v);
  if (!g) return null;
  // back to x: Σ gⱼ ((x − x̄)/s)ʲ  →  Σ βⱼ xʲ   (binomial expansion)
  const beta = new Array(P).fill(0);
  for (let j = 0; j < P; j++) for (let i = 0; i <= j; i++) beta[i] += g[j] * binom(j, i) * (-mx) ** (j - i) / sx ** j;
  const fit = (x) => { const t = (x - mx) / sx; let s = 0, p = 1; for (let j = 0; j < P; j++) { s += g[j] * p; p *= t; } return s; };
  const yhat = xs.map(fit), my = ys.reduce((s, v) => s + v, 0) / n;
  let SST = 0, SSE = 0, SSR = 0;
  for (let i = 0; i < n; i++) { SST += (ys[i] - my) ** 2; SSE += (ys[i] - yhat[i]) ** 2; SSR += (yhat[i] - my) ** 2; }
  const R2 = 1 - SSE / SST;
  return { d, beta, fit, yhat, SST, SSE, SSR, R2, adjR2: 1 - (1 - R2) * (n - 1) / (n - P), residuals: ys.map((y, i) => y - yhat[i]) };
}

const binom = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };

export function pearson(a, b) {
  const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return sab / Math.sqrt(saa * sbb);
}
