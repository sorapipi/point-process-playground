import type { Arrival } from './simulateMulti'

// Fixed unit-mass kernels. The bank includes both default Z pathways.
export const bases = [
  { beta: 0.6, delayed: false }, { beta: 2, delayed: false }, { beta: 4, delayed: false },
  { beta: 1, delayed: true }, { beta: 2.2, delayed: true },
]
const M = bases.length

/** Q(df/2, statistic/2). Integer df makes log Gamma a short recurrence.
 * Use the lower series near zero and Lentz's upper continued fraction in the tail. */
export function chiSquareTail(statistic: number, df: number) {
  if (!Number.isInteger(df) || df < 1 || !(statistic >= 0)) throw new RangeError('Invalid chi-square arguments')
  if (statistic === 0) return 1
  if (statistic === Infinity) return 0
  const a = df / 2, x = statistic / 2
  let logGamma = df % 2 ? Math.log(Math.PI) / 2 : 0
  for (let z = a - 1; z > 0; z--) logGamma += Math.log(z)
  const scale = Math.exp(a * Math.log(x) - x - logGamma)
  if (x < a + 1) {
    let term = 1 / a, sum = term
    for (let i = 1; i <= 1000; i++) {
      term *= x / (a + i)
      sum += term
      if (term < 1e-15 * sum) break
    }
    return Math.max(0, 1 - scale * sum)
  }
  const guard = (v: number) => Math.abs(v) < 1e-300 ? 1e-300 : v
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d
  for (let i = 1; i <= 1000; i++) {
    b += 2
    const u = i * (a - i)
    d = 1 / guard(b + u * d)
    c = guard(b + u / c)
    const ratio = c * d
    h *= ratio
    if (Math.abs(ratio - 1) < 1e-15) break
  }
  return scale * h
}

export interface Background {
  value: (node: number, time: number) => number
  integral: (node: number, T: number) => number
}
const stationary: Background = { value: () => 1, integral: (_, T) => T }

/** Column zero is the baseline shape. Cache each predictable design row
 * once, grouped by target, so a complete EM sweep costs O(N K M). */
function design(events: Arrival[], K: number, T: number, background: Background) {
  const width = 1 + K * M
  const exposure = new Float64Array(width)
  const mass = new Float64Array(width), moment = new Float64Array(width)
  const X = Array.from({ length: K }, () => [] as number[])
  let last = 0, pending = 0
  for (const { time, node } of events) {
    if (!(time >= last && time <= T && Number.isInteger(node) && X[node])) throw new RangeError('Invalid event')
    const dt = time - last
    // Tied arrivals must all see the same left limit. Each event enters
    // the state exactly once, at the next strictly later observation.
    while (events[pending].time < time) {
      const source = events[pending++].node
      for (let m = 0; m < M; m++) mass[1 + source * M + m]++
    }
    const row = X[node]
    row.push(background.value(node, time))
    for (let m = 0; m < M; m++) {
      const { beta, delayed } = bases[m]
      const decay = Math.exp(-beta * dt)
      for (let col = m + 1; col < width; col += M) {
        moment[col] = (moment[col] + mass[col] * dt) * decay
        mass[col] *= decay
      }
      const x = beta * (T - time)
      exposure[1 + node * M + m] += Math.max(0, -Math.expm1(-x) - (delayed ? x * Math.exp(-x) : 0))
    }
    for (let col = 1; col < width; col++) {
      const { beta, delayed } = bases[(col - 1) % M]
      row.push(delayed ? beta ** 2 * moment[col] : beta * mass[col])
    }
    last = time
  }
  return X.map((row, i) => {
    const D = exposure.slice()
    D[0] = background.integral(i, T)
    return { X: new Float64Array(row), D }
  })
}

function fitRow({ X, D }: { X: Float64Array; D: Float64Array }, mask = -1) {
  const width = D.length
  const w = D.map((d, c) => {
    if (!d || !X.length) return 0
    if (!c) return 0.7 * X.length / width / d
    return Math.floor((c - 1) / M) === mask ? 0 : 0.3 / (width - 1)
  })
  const sums = new Float64Array(width)
  const history: number[] = []
  for (let iter = 0; ; iter++) {
    sums.fill(0)
    let ll = 0
    for (let c = 0; c < width; c++) ll -= w[c] * D[c]
    for (let r = 0; r < X.length; r += width) {
      let rate = 0
      for (let c = 0; c < width; c++) rate += w[c] * X[r + c]
      if (!(rate > 0)) throw new RangeError('Zero intensity at an observed event')
      ll += Math.log(rate)
      const inverse = 1 / rate
      for (let c = 0; c < width; c++) sums[c] += X[r + c] * inverse
    }
    history.push(ll)
    if (iter >= 500 || (iter && Math.abs(ll - history[iter - 1]) < 1e-8)) break
    // The factor w[c] is constant across the E-step. A masked zero stays zero.
    for (let c = 0; c < width; c++) w[c] = D[c] ? w[c] * sums[c] / D[c] : 0
  }
  return { mu: w[0], weights: Array.from(w.slice(1)), history, ll: history[history.length - 1] }
}

export function estimatorEm(events: Arrival[], K: number, T: number, background = stationary) {
  if (!Number.isInteger(K) || K < 1 || !(T > 0 && Number.isFinite(T))) throw new RangeError('Invalid window')
  const data = design(events, K, T, background)
  const rows = data.map(row => fitRow(row))
  const edges = rows.map(({ weights, ll }, i) => rows.map((_, j) => {
    const llNull = fitRow(data[i], j).ll
    const lrt = Math.max(0, 2 * (ll - llNull))
    const weight = weights.slice(j * M, (j + 1) * M).reduce((s, v) => s + v, 0)
    return { weight, llNull, lrt, pValue: chiSquareTail(lrt, M) }
  }))
  return { rows, edges, Ahat: edges.map(row => row.map(e => e.weight)), df: M }
}
