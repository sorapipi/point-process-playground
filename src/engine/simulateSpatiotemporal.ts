import { mulberry32 } from './prng'
import { integrate } from './diagnostics'
import type { Point } from './simulate1d'

export interface Epicenter { time: number; x: number; y: number }
export interface SpatialEvent extends Point, Epicenter {}
export interface SpatialConfig {
  mu0: number
  background: 'uniform' | 'hotspots' | 'fault'
  n: number
  beta: number
  sigma: number
  seed: number
  T: number
  manualShocks?: Epicenter[]
  maxEvents?: number
}

const centers = [[0.23, 0.32], [0.48, 0.76], [0.79, 0.43]]
const urban = 0.075
// For fixed x, the vertical displacement is sqrt(1 + slope²) times the perpendicular distance.
const vertical = 0.05 * Math.hypot(1, 0.6)
const axis = (d: number, s: number) => Math.exp(-0.5 * (d / s) ** 2) / (Math.sqrt(2 * Math.PI) * s)
const mass = (center: number, s: number) => integrate(u => axis(u - center, s), 0, 1)
const urbanMass = centers.reduce((a, [x,y]) => a + mass(x, urban) * mass(y, urban), 0)
const faultMass = integrate(x => mass(0.2 + 0.6 * x, vertical), 0, 1)

function density(mode: SpatialConfig['background'], x: number, y: number) {
  if (mode === 'uniform') return 1
  if (mode === 'fault') return axis(y - 0.2 - 0.6 * x, vertical) / faultMass
  let sum = 0
  for (const [cx,cy] of centers) sum += axis(x - cx, urban) * axis(y - cy, urban)
  return sum / urbanMass
}

type Random = ReturnType<typeof mulberry32>
function gaussian(rng: Random, sigma: number) {
  const radius = sigma * Math.sqrt(-2 * Math.log(rng.uniform()))
  const angle = 2 * Math.PI * rng.uniform()
  return [radius * Math.cos(angle), radius * Math.sin(angle)]
}

const inside = (x: number, y: number) => x >= 0 && x <= 1 && y >= 0 && y <= 1

function location(rng: Random, mode: SpatialConfig['background']) {
  if (mode === 'uniform') return [rng.uniform(), rng.uniform()]
  for (;;) {
    if (mode === 'fault') {
      const x = rng.uniform(), y = 0.2 + 0.6 * x + gaussian(rng, vertical)[0]
      if (inside(x, y)) return [x, y]
    } else {
      const [x,y] = centers[Math.floor(centers.length * rng.uniform())]
      const [dx,dy] = gaussian(rng, urban)
      if (inside(x + dx, y + dy)) return [x + dx, y + dy]
    }
  }
}

export const SPATIAL_CAP = 1500

export function simulateSpatiotemporal(config: SpatialConfig) {
  const { T, seed, mu0, n, beta, sigma, background, manualShocks = [], maxEvents = SPATIAL_CAP } = config
  if (![T, beta, sigma].every(v => Number.isFinite(v) && v > 0) ||
      ![mu0, mu0 * T, n].every(v => Number.isFinite(v) && v >= 0) ||
      !['uniform', 'hotspots', 'fault'].includes(background) ||
      !Number.isInteger(maxEvents) || maxEvents < 1) throw new RangeError('Invalid spatial parameters')
  const cap = Math.min(maxEvents, SPATIAL_CAP)
  const rng = mulberry32(seed)
  const events: SpatialEvent[] = []
  // Independent streams keep an added shock from redrawing earlier families.
  const streams = new Map<number, Random>()
  function add(time: number, x: number, y: number, parent?: SpatialEvent, shock = false) {
    const id = events.length
    events.push({ id, time, x, y, shock, parentId: parent?.id ?? null, clusterId: parent?.clusterId ?? id,
      generation: parent ? parent.generation + 1 : 0 })
  }
  // Superpose small exact Poisson draws. The general PRNG uses an approximation at 30.
  function draw(random: Random, mean: number, sample: () => void) {
    for (let left = mean; left > 0 && events.length < cap; left -= 25) {
      const count = random.poisson(Math.min(25, left))
      for (let j = 0; j < count && events.length < cap; j++) sample()
    }
  }
  draw(rng, mu0 * T, () => {
    const time = rng.uniform() * T
    const [x,y] = location(rng, background)
    add(time, x, y)
  })
  for (const { time, x, y } of manualShocks) {
    if (events.length === cap) break
    if (!(time >= 0 && time <= T && inside(x, y))) throw new RangeError('Invalid epicenter')
    streams.set(events.length, mulberry32(seed ^ Math.imul(streams.size + 1, 0x9e3779b9)))
    add(time, x, y, undefined, true)
  }
  for (let i = 0; i < events.length && events.length < cap; i++) {
    const parent = events[i], random = streams.get(parent.clusterId) ?? rng
    const fraction = -Math.expm1(-beta * (T - parent.time))
    draw(random, n * fraction, () => {
      const delay = -Math.log1p(-random.uniform() * fraction) / beta
      const time = Math.min(T, parent.time + delay)
      const [dx, dy] = gaussian(random, sigma)
      const x = parent.x + dx, y = parent.y + dy
      if (time > parent.time && inside(x, y)) add(time, x, y, parent)
    })
  }
  events.sort((a,b) => a.time - b.time)
  return { events, truncated: events.length === cap }
}

// Cell centers, increasing y by row. Reuse the static background during playback.
const backgrounds = new Map<string, Float32Array>()
export function evaluateSpatialField(c: SpatialConfig, events: readonly Epicenter[], tQuery: number, gridSize = 64) {
  const { background, mu0, n, sigma, beta } = c
  if (!Number.isInteger(gridSize) || gridSize < 1) throw new RangeError('Invalid grid')
  const key = background + '/' + gridSize
  let base = backgrounds.get(key)
  if (!base) {
    base = new Float32Array(gridSize ** 2)
    for (let j = 0; j < gridSize; j++) for (let i = 0; i < gridSize; i++) {
      base[j * gridSize + i] = density(background, (i + 0.5) / gridSize, (j + 0.5) / gridSize)
    }
    if (backgrounds.size >= 6) backgrounds.clear()
    backgrounds.set(key, base)
  }
  const field = base.map(v => mu0 * v)
  if (!n) return field
  // Separable Gaussian needs only 2 * gridSize exponentials per active source.
  const xs = new Float64Array(gridSize)
  const jump = n * beta / (2 * Math.PI * sigma ** 2)
  for (const e of events) {
    if (e.time >= tQuery) continue
    const decay = Math.exp(-beta * (tQuery - e.time))
    if (decay <= 1e-4) continue
    for (let i = 0; i < gridSize; i++) xs[i] = Math.exp(-0.5 * (((i + 0.5) / gridSize - e.x) / sigma) ** 2)
    for (let j = 0; j < gridSize; j++) {
      const row = jump * decay * Math.exp(-0.5 * (((j + 0.5) / gridSize - e.y) / sigma) ** 2)
      for (let i = 0; i < gridSize; i++) field[j * gridSize + i] += row * xs[i]
    }
  }
  return field
}

/** Pre-absorption marginal, sampled at left limits on a regular grid. */
export function marginalTimeline(c: SpatialConfig, events: readonly Epicenter[], resolution = 600) {
  if (!Number.isInteger(resolution) || resolution < 1) throw new RangeError('Invalid resolution')
  let index = 0, last = 0, excess = 0
  return Array.from({ length: resolution + 1 }, (_, i) => {
    const time = c.T * (i / resolution)
    excess *= Math.exp(-c.beta * (time - last))
    while (index < events.length && events[index].time < time) {
      excess += c.n * c.beta * Math.exp(-c.beta * (time - events[index++].time))
    }
    last = time
    return { time, value: c.mu0 + excess }
  })
}
