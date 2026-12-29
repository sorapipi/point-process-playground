import { ksTest } from './diagnostics'
import { bases, estimatorEm } from './estimatorEm'

export const CSV_LIMIT = 5000
export const CSV_BYTES = 2 * 1024 * 1024

export function parseTimestamps(text: string) {
  if (text.length > CSV_BYTES) throw new RangeError('Choose a file or paste text up to 2 MB.')
  const times: number[] = []
  let first = true
  for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
    const cell = line.trim().replace(/^"([^"]*)"$/, '$1').trim()
    if (!line.trim()) continue
    const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(cell)
    if (first && !numeric && /^[\p{L}_][^,;\t]*$/u.test(cell) && !/^(nan|infinity)$/i.test(cell)) {
      first = false
      continue
    }
    first = false
    if (!numeric || !Number.isFinite(Number(cell))) {
      throw new RangeError(`Row ${index + 1} needs one finite numeric timestamp.`)
    }
    times.push(Number(cell))
  }
  times.sort((a,b) => a - b)
  const truncated = times.length > CSV_LIMIT
  const origin = times[0]
  const shifted = times.slice(0, CSV_LIMIT).map(t => t - origin)
  const T = shifted[shifted.length - 1]
  if (!(T > 0 && Number.isFinite(T) && Number.isFinite(T * 4) && Number.isFinite(shifted.length / T))) {
    throw new RangeError('Provide at least two distinct timestamps with a finite time span.')
  }
  return { times: shifted, T, origin, truncated }
}

// Integrate the fitted basis bank between successive arrivals in O(NM).
// Start at the first timestamp, so there is no artificial zero-length first wait.
function cumulative(times: number[], mu: number, weights: number[]) {
  const mass = bases.map(() => 0), moment = bases.map(() => 0)
  let total = 0
  return times.slice(1).map((time, i) => {
    const dt = time - times[i]
    total += mu * dt
    bases.forEach(({ beta, delayed }, m) => {
      mass[m]++
      const x = beta * dt, decay = Math.exp(-x), area = -Math.expm1(-x)
      const integral = delayed
        ? beta * moment[m] * area + mass[m] * Math.max(0, area - x * decay)
        : mass[m] * area
      total += weights[m] * integral
      moment[m] = (moment[m] + mass[m] * dt) * decay
      mass[m] *= decay
    })
    return total
  })
}

export function csvFit(text: string) {
  const { times, T, origin, truncated } = parseTimestamps(text)
  const rate = times.length / T
  const fit = estimatorEm(times.map(time => ({ time, node: 0 })), 1, T)
  const { mu, weights } = fit.rows[0]
  const { weight: n, lrt, pValue } = fit.edges[0][0]
  if (![mu, n, lrt, pValue].every(Number.isFinite)) throw new RangeError('Rescale the timestamps and try again.')
  return {
    count: times.length, T, origin, truncated, rate, mu, n, weights, lrt, pValue,
    ties: times.some((t, i) => i > 0 && t === times[i - 1]),
    model: ksTest(cumulative(times, mu, weights)),
    baseline: ksTest(times.slice(1).map(t => rate * t)),
  }
}
