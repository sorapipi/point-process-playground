import { phi, type Link } from './kernels'
import { integrate, ksTest } from './diagnostics'
import { mulberry32 } from './prng'
import { spectralRadius } from './spectrum'
import type { Sample } from './simulate1d'

export { spectralRadius }
export interface MultiConfig {
  mu: number[]
  A: number[][]
  beta: number | number[][]
  link: Link
  T: number
  seed: number
}

export interface Arrival { time: number; node: number }
export interface Process {
  size: number
  rate: (node: number, time: number, bound?: boolean) => number
  advance: (time: number, node?: number) => void
}

export const MULTI_CAP = 2500

/** One uniform mark both thins the superposition and chooses its source. */
export function thin(process: Process, T: number, seed: number, cap = MULTI_CAP) {
  const rng = mulberry32(seed)
  const events: Arrival[] = []
  let time = 0
  while (events.length < cap) {
    let bound = 0
    for (let i = 0; i < process.size; i++) bound += process.rate(i, time, true)
    if (!bound) break
    time += rng.exponential(bound)
    if (time > T) break
    let mark = rng.uniform() * bound
    let node = 0
    while (node < process.size && (mark -= process.rate(node, time)) >= 0) node++
    if (node < process.size) events.push({ time, node })
    process.advance(time, node < process.size ? node : undefined)
  }
  return { events, truncated: events.length === cap }
}

/** Merge a regular grid with the two limits at each arrival. Integrate
 * against a fixed history up to the jump, recording only the firing row. */
export function tracks(process: Process, events: Arrival[], T: number, diagnose: boolean) {
  const rows = Array.from({ length: process.size }, () => ({
    curve: [] as Sample[], times: [] as number[], cumulative: [] as number[], total: 0,
  }))
  function sample(time: number) {
    rows.forEach((r, i) => r.curve.push({ time, value: process.rate(i, time) }))
  }
  let index = 0, previous = 0
  for (let j = 0; j <= 2400; j++) {
    const t = j === 2400 ? T : T * j / 2400
    while (index < events.length && events[index].time <= t) {
      const { time, node } = events[index++]
      sample(time)
      rows[node].times.push(time)
      if (diagnose) {
        rows.forEach((row, i) => row.total += integrate(s => process.rate(i, s), previous, time))
        rows[node].cumulative.push(rows[node].total)
      }
      process.advance(time, node)
      sample(time)
      previous = time
    }
    sample(t)
  }
  return rows.map(({ times, curve, cumulative }) => ({ times, curve, fit: diagnose ? ksTest(cumulative) : null }))
}

function exponentialNetwork({ mu, A, beta, link }: MultiConfig): Process {
  const rates = typeof beta === 'number' ? A.map(row => row.map(() => beta)) : beta
  const R = A.map(row => row.map(() => 0))
  let last = 0
  return {
    size: mu.length,
    rate(i, t, bound) {
      let input = mu[i]
      for (let j = 0; j < mu.length; j++) {
        // Inhibition recovers between events, so omit it entirely from the envelope.
        if (bound && A[i][j] <= 0) continue
        input += A[i][j] * R[i][j] * Math.exp(-rates[i][j] * (t - last))
      }
      return phi(link, input)
    },
    advance(t, node) {
      for (let i = 0; i < mu.length; i++) {
        for (let j = 0; j < mu.length; j++) {
          R[i][j] *= Math.exp(-rates[i][j] * (t - last))
          if (node === j) R[i][j] += rates[i][j]
        }
      }
      last = t
    },
  }
}

export function simulateMulti(config: MultiConfig) {
  const { A, mu, beta, T, seed } = config
  const spectrum = spectralRadius(A)
  const positive = (x: number) => Number.isFinite(x) && x > 0
  const validRates = typeof beta === 'number' ? positive(beta)
    : beta.length === A.length && beta.every(r => r.length === A.length && r.every(positive))
  if (!positive(T) || !validRates || mu.length !== A.length || mu.some(x => !Number.isFinite(x) || x < 0)) {
    throw new RangeError('Invalid network parameters')
  }
  const sample = thin(exponentialNetwork(config), T, seed)
  const end = sample.truncated ? sample.events[sample.events.length - 1].time : T
  return { ...sample, ...spectrum, end,
    tracks: tracks(exponentialNetwork(config), sample.events, end, !sample.truncated) }
}
