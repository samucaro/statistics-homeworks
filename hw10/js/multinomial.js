// =============================================================================
// multinomial.js — Poisson limit of the Multinomial distribution
// HMWK 10 — Statistics (Sapienza, MSc Cybersecurity, A.A. 2026/27)
//
// n independent trials, each falling in one of k "rare" categories with
// probability p_i = λ_i / n, or in the residual category with 1 − Σp_i.
// (N₁, …, N_k) is the multinomial vector of the rare counts. As n → ∞ with the
// λ_i fixed its law converges to that of k INDEPENDENT Poisson(λ_i) variables.
// We measure the distance EXACTLY (total variation, by enumeration) and by
// simulation (n categorical draws per sample — no Poisson draws anywhere).
// =============================================================================

import { makeRng } from "../../hw3/js/rng.js";

const LNF = [0];
const lnFact = (a) => { for (let i = LNF.length; i <= a; i++) LNF[i] = LNF[i - 1] + Math.log(i); return LNF[a]; };
/** ln(n! / (n − A)!) = Σ_{j<A} ln(n − j): summed directly, no cancellation of huge numbers. */
const lnFall = (n, A) => { let s = 0; for (let j = 0; j < A; j++) s += Math.log(n - j); return s; };

/**
 * Exact total-variation distance between Multinomial(n; λ/n) restricted to the
 * rare counts and the product of Poisson(λ_i), by enumeration of the box
 * 0 ≤ a_i ≤ M (M chosen so that both tails outside it are < 1e-12).
 */
export function tv(lams, n) {
  const k = lams.length, L = lams.reduce((s, v) => s + v, 0);
  const p = lams.map((l) => l / n), lnP = p.map(Math.log), lnRest = Math.log1p(-L / n), lnLam = lams.map(Math.log);
  const M = Math.ceil(Math.max(...lams) + 12 * Math.sqrt(Math.max(...lams)) + 15);
  const a = new Array(k).fill(0), FALL = [0];
  for (let A = 1; A <= k * M; A++) FALL[A] = FALL[A - 1] + (A - 1 < n ? Math.log(n - A + 1) : -Infinity);
  let d = 0, massM = 0, massP = 0;
  const visit = (i, A) => {
    if (i === k) {
      if (A > n) return;
      let lm = FALL[A] + (n - A) * lnRest, lp = -L;
      for (let r = 0; r < k; r++) { lm += a[r] * lnP[r] - lnFact(a[r]); lp += a[r] * lnLam[r] - lnFact(a[r]); }
      const pm = Math.exp(lm), pp = Math.exp(lp);
      d += Math.abs(pm - pp); massM += pm; massP += pp;
      return;
    }
    for (a[i] = 0; a[i] <= M; a[i]++) visit(i + 1, A + a[i]);
  };
  visit(0, 0);
  // mass outside the box (tiny) counted as fully disjoint: an upper bound, never an underestimate
  return 0.5 * (d + (1 - massM) + (1 - massP));
}

/** m multinomial samples, each built from n categorical trials (inverse CDF on a uniform). */
export async function sampleMultinomial(lams, n, m, seed, onProgress) {
  const rng = makeRng(seed), k = lams.length, cum = [];
  let c = 0; for (const l of lams) { c += l / n; cum.push(c); }
  const out = lams.map(() => new Int32Array(m));
  for (let j = 0; j < m; j++) {
    const cnt = new Int32Array(k);
    for (let t = 0; t < n; t++) {
      const u = rng();
      if (u < c) { let i = 0; while (u >= cum[i]) i++; cnt[i]++; }     // rare category i; else residual
    }
    for (let i = 0; i < k; i++) out[i][j] = cnt[i];
    if (j % 100 === 99) { onProgress?.((j + 1) / m); await new Promise((r) => setTimeout(r, 0)); }
  }
  onProgress?.(1);
  return out;
}

export const poissonPmf = (a, l) => Math.exp(-l + a * Math.log(l) - lnFact(a));
export const binomPmf = (a, n, p) => (a > n ? 0 : Math.exp(lnFall(n, a) - lnFact(a) + a * Math.log(p) + (n - a) * Math.log1p(-p)));
