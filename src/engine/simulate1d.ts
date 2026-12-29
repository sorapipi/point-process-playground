import { branchingRatio, g, G, offspringDelay, phi, validate, type Model } from './kernels'
import { mulberry32 } from './prng'

export interface Point {
  id: number
  time: number
  parentId: number | null
  clusterId: number
  generation: number
  shock: boolean
}

export interface Config extends Model {
  seed: number
  manualShocks?: number[]
  maxEvents?: number
}

export interface Simulation {
  events: Point[]
  truncated: boolean
  method: 'branching' | 'thinning'
  hasTree: boolean
}

export const EVENT_CAP = 2000

/** History includes only events already processed, possibly at the same time. */
export function intensity(m: Model, history: readonly Point[], t: number, count = history.length) {
  let sum = m.mu
  for (let i = 0; i < count; i++) sum += g(m.kernel, t - history[i].time)
  return phi(m.link, sum)
}

/**
 * Sweep a sorted history. At the last event, store the sums of exp(-beta*age)
 * and age*exp(-beta*age). This gives exact O(1) future queries between events
 * for exponential and Erlang kernels, including out-of-order quadrature nodes.
 */
export function intensitySweep(m: Model, history: readonly Point[]) {
  const k = m.kernel
  let count = 0, last = 0, mass = 0, moment = 0
  function advance() {
    const time = history[count++].time
    if (k.kind !== 'power') {
      const dt = time - last
      const decay = Math.exp(-k.beta * dt)
      moment = (moment + mass * dt) * decay
      mass = mass * decay + 1
    }
    last = time
  }
  function at(t: number) {
    if (k.kind === 'power') return intensity(m, history, t, count)
    const dt = t - last
    const factor = k.kind === 'exponential' ? mass : k.beta ** 2 * (moment + mass * dt)
    return phi(m.link, m.mu + k.alpha * Math.exp(-k.beta * dt) * factor)
  }
  return { advance, at }
}

export function upperBound(m: Model, history: readonly Point[], t: number) {
  const k = m.kernel
  let positive = 0
  // Negative terms can recover all the way to zero. Drop them, even at a rejection.
  // Each Erlang contribution can still reach its peak until age 1/beta.
  for (const e of history) {
    const age = t - e.time
    const peakAge = k.kind === 'erlang' ? Math.max(age, 1 / k.beta) : age
    positive += Math.max(0, g(k, peakAge))
  }
  return phi(m.link, m.mu + positive)
}

export function simulate1d(config: Config): Simulation {
  validate(config)
  const { mu, T, kernel, link, seed, manualShocks = [], maxEvents = EVENT_CAP } = config
  if (!Number.isInteger(maxEvents) || maxEvents < 1) throw new RangeError('Invalid event cap')
  const cap = Math.min(maxEvents, EVENT_CAP)
  const shocks = manualShocks.filter(t => t >= 0 && t <= T).sort((a, b) => a - b)
  const hasTree = link === 'linear' && branchingRatio(kernel) >= 0
  const rng = mulberry32(seed)
  const events: Point[] = []

  function add(time: number, parent?: Point, shock = false) {
    const id = events.length
    events.push({ id, time, shock, parentId: parent?.id ?? null, clusterId: parent?.clusterId ?? id,
      generation: parent ? parent.generation + 1 : 0 })
  }

  if (hasTree && !shocks.length) {
    // Poisson superposition keeps the exact small-mean sampler even for large means.
    function draw(mean: number, parent?: Point) {
      const start = parent?.time ?? 0
      for (let left = mean; left > 0 && events.length < cap; left -= 25) {
        const n = rng.poisson(Math.min(25, left))
        for (let i = 0; i < n && events.length < cap; i++) {
          const dt = parent ? offspringDelay(kernel, rng.uniform() * mean, T - start) : rng.uniform() * T
          if (start + dt > start) add(Math.min(T, start + dt), parent)
        }
      }
    }
    draw(mu * T)
    // Breadth-first traversal avoids recursion depth limits. IDs survive sorting.
    for (let i = 0; i < events.length && events.length < cap; i++) {
      draw(G(kernel, T - events[i].time), events[i])
    }
    events.sort((a, b) => a.time - b.time)
    return { events, truncated: events.length === cap, method: 'branching', hasTree }
  }

  // Ogata proposals expire at each deterministic shock. For positive linear
  // intensities, mark accepted points by their exact conditional parent weights.
  let t = 0, next = 0
  const sweep = intensitySweep(config, events)
  while (events.length < cap && (t < T || next < shocks.length)) {
    const bound = kernel.kind === 'exponential'
      ? (kernel.alpha < 0 ? phi(link, mu) : sweep.at(t))
      : upperBound(config, events, t)
    const candidate = bound > 0 ? t + rng.exponential(bound) : Infinity
    if (next < shocks.length && shocks[next] <= candidate) {
      t = shocks[next++]
      add(t, undefined, true)
      sweep.advance()
      continue
    }
    if (candidate > T) break
    t = candidate
    const weight = rng.uniform() * bound
    if (weight >= sweep.at(t)) continue
    let parent: Point | undefined
    if (hasTree && weight >= mu) {
      let residual = weight - mu
      for (const e of events) {
        residual -= g(kernel, t - e.time)
        if (residual < 0) { parent = e; break }
      }
    }
    add(t, parent)
    sweep.advance()
  }
  return { events, truncated: events.length === cap, method: 'thinning', hasTree }
}

export interface Sample { time: number; value: number }

/** Merge the regular grid with both one-sided limits at each jump. */
export function intensityCurve(m: Model, events: readonly Point[], resolution = 2400) {
  if (!Number.isInteger(resolution) || resolution < 1) throw new RangeError('Invalid grid resolution')
  const samples: Sample[] = []
  const sweep = intensitySweep(m, events)
  let count = 0
  function sample(time: number) {
    samples.push({ time, value: sweep.at(time) })
  }
  for (let i = 0; i <= resolution; i++) {
    const t = m.T * i / resolution
    while (count < events.length && events[count].time <= t) {
      const time = events[count].time
      sample(time)
      sweep.advance()
      count++
      sample(time)
    }
    sample(t)
  }
  return samples
}

/** Excludes siblings and their subtrees. */
export function lineage(events: readonly Point[], id: number) {
  const byId = new Map(events.map(e => [e.id, e]))
  const related = new Set([id])
  for (const e of events) {
    if (e.parentId !== null && related.has(e.parentId)) related.add(e.id)
  }
  let ancestor = byId.get(id)?.parentId
  while (ancestor != null) {
    related.add(ancestor)
    ancestor = byId.get(ancestor)?.parentId
  }
  return related
}
