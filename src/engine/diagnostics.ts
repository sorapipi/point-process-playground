import { branchingRatio, G, type Model } from './kernels'
import { intensitySweep, type Point } from './simulate1d'

// Adaptive composite Simpson rule. Endpoints see the same fixed history
// as the interior, so jumps are never integrated across an event.
export function integrate(f: (t: number) => number, a: number, b: number) {
  function refine(l: number, r: number, fl: number, fm: number, fr: number,
                  tolerance: number, depth: number): number {
    const mid = (l + r) / 2
    const u = f((l + mid) / 2), v = f((mid + r) / 2)
    const coarse = (r - l) * (fl + 4 * fm + fr) / 6
    const fine = (r - l) * (fl + 4 * u + 2 * fm + 4 * v + fr) / 12
    if (!depth || Math.abs(fine - coarse) <= 15 * tolerance) return fine + (fine - coarse) / 15
    return refine(l, mid, fl, u, fm, tolerance / 2, depth - 1)
      + refine(mid, r, fm, v, fr, tolerance / 2, depth - 1)
  }
  return refine(a, b, f(a), f((a + b) / 2), f(b), 1e-8, 20)
}

/** Cumulative Lambda at every event (including deterministic shocks). */
export function compensator(m: Model, events: readonly Point[]) {
  const k = m.kernel
  const analytic = m.link === 'linear' && branchingRatio(k) >= 0
  const sweep = intensitySweep(m, events)
  let total = 0, prev = 0
  return events.map(({ time }, i) => {
    if (analytic) {
      total = m.mu * time
      for (let j = 0; j < i; j++) total += G(k, time - events[j].time)
    } else {
      const f = sweep.at
      // Sample the rising lobe even when a long gap hides it from the midpoints.
      const split = k.kind === 'erlang' ? prev + 1 / k.beta : time
      if (split < time) total += integrate(f, prev, split) + integrate(f, split, time)
      else total += integrate(f, prev, time)
      sweep.advance()
    }
    prev = time
    return total
  })
}

export function ksTest(cumulative: number[]) {
  const tau = cumulative.map((x, i) => Math.max(0, x - (cumulative[i - 1] ?? 0)))
  const pit = tau.map(t => -Math.expm1(-t))
  const sorted = [...pit].sort((a, b) => a - b)
  const n = sorted.length
  let d = 0
  const cdf = sorted.map((u, i) => {
    // Both sides of the empirical CDF step matter for the two-sided KS statistic.
    d = Math.max(d, (i + 1) / n - u, u - i / n)
    return { u, probability: (i + 1) / n }
  })
  const band = n ? 1.36 / Math.sqrt(n) : null
  return { tau, pit, cdf, d: n ? d : null, band, pass: band === null ? null : d <= band }
}

export type Fit = ReturnType<typeof ksTest>

export function diagnostics(m: Model, events: readonly Point[]) {
  const cumulative = compensator(m, events)
  // A forced event changes the history but does not end a stochastic waiting time.
  const observed = events.filter(e => !e.shock)
  const rate = observed.length / m.T
  return {
    model: ksTest(cumulative.filter((_, i) => !events[i].shock)),
    baseline: ksTest(observed.map(e => rate * e.time)),
    rate,
  }
}
