import type { Model } from './engine/kernels'
import type { MultiConfig } from './engine/simulateMulti'
import type { ConfounderConfig } from './engine/confounder'
import type { Epicenter, SpatialConfig } from './engine/simulateSpatiotemporal'

export type MultiModel = Omit<MultiConfig, 'seed' | 'beta'> & { beta: number }
export type SpatialModel = Omit<SpatialConfig, 'seed' | 'manualShocks' | 'maxEvents'>
interface States {
  1: { model: Model; manualShocks: number[]; arcs: boolean }
  2: { model: MultiModel; selected: [number, number] }
  3: { model: Omit<ConfounderConfig, 'seed' | 'reveal'>; reveal: boolean }
  4: { model: SpatialModel; manualShocks: Epicenter[]; time: number; speed: number; arrows: boolean }
}

export type Shared<L extends keyof States = keyof States> = {
  [K in L]: { lab: K; seed: number; state: States[K] & { preset: number } }
}[L]

type Check = (v: unknown) => boolean
function object(shape: Record<string, Check>): Check {
  return v => !!v && typeof v === 'object' && !Array.isArray(v) &&
    Object.keys(v).length === Object.keys(shape).length &&
    Object.entries(shape).every(([key, check]) => Object.hasOwn(v, key) && check((v as Record<string, unknown>)[key]))
}
const range = (min: number, max: number): Check => v => typeof v === 'number' && v >= min && v <= max
const integer = (min: number, max: number): Check => v => Number.isInteger(v) && range(min,max)(v)
const list = (check: Check, min: number, max: number): Check =>
  v => Array.isArray(v) && v.length >= min && v.length <= max && v.every(check)
const oneOf = (...choices: unknown[]): Check => v => choices.includes(v)
const bool = oneOf(true, false)
const link = oneOf('linear','softplus')
const mu = range(0,2)
const kernel: Check = v =>
  object({ kind: oneOf('power'), c: mu, tau0: range(0.1,3), p: range(1.05,4) })(v) ||
  object({ kind: oneOf('erlang'), alpha: mu, beta: range(0.1,4) })(v) ||
  object({ kind: oneOf('exponential'), alpha: range(-2,2), beta: range(0.1,4) })(v)
const unit = range(0,1)
const schemas: Record<keyof States, Check> = {
  1: object({
    preset: integer(0,4), arcs: bool, manualShocks: list(range(0,200),0,2000),
    model: object({ mu, kernel, link, T: integer(10,200) }),
  }),
  2: object({
    preset: integer(0,4), selected: list(integer(0,3),2,2),
    model: object({ mu: list(mu,2,4), link, T: integer(10,250), beta: range(0.1,6),
      A: list(list(range(-2,2),2,4),2,4) }),
  }),
  3: object({
    preset: integer(0,3), reveal: bool,
    model: object({ mechanism: oneOf('latent','wave'), T: integer(25,500), direct: unit,
      mu: range(0,3), muZ: range(0,1.5), selfZ: range(0,0.7), xz: range(0,1.5), yz: range(0,1.5),
      lag: range(0.1,3), amp: unit, period: integer(4,40), phaseLag: range(0,6) }),
  }),
  4: object({
    preset: integer(0,3), arrows: bool, time: range(0,120), speed: oneOf(0.5,1,2),
    manualShocks: list(object({ time: range(0,120), x: unit, y: unit }),0,1500),
    model: object({ background: oneOf('uniform','hotspots','fault'), T: integer(10,120),
      mu0: range(0,6), n: range(0,2), beta: range(0.1,4), sigma: range(0.015,0.25) }),
  }),
}

function valid(data: unknown): data is Shared {
  if (!object({ lab: integer(1,4), seed: integer(0,999999999), state: () => true })(data)) return false
  const share = data as Shared
  if (!schemas[share.lab](share.state)) return false
  switch (share.lab) {
    case 1: return share.state.manualShocks.every(t => t <= share.state.model.T)
    case 2: {
      const { A, mu } = share.state.model
      return A.length === mu.length && A.every(row => row.length === mu.length) &&
        share.state.selected.every(i => i < mu.length)
    }
    case 3: return true
    case 4: return share.state.time <= share.state.model.T &&
      share.state.manualShocks.every(e => e.time <= share.state.model.T)
  }
}

// The schema contains only ASCII enums, numeric fields and booleans.
export function encodeState(data: Shared) {
  if (!valid(data)) throw new RangeError('Invalid lab settings')
  return '#s=' + btoa(JSON.stringify(data)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '')
}

export function decodeState(hash: string): Shared | null {
  if (hash.length > 200000 || !/^#s=[\w-]+$/.test(hash)) return null
  try {
    const data: unknown = JSON.parse(atob(hash.slice(3).replaceAll('-','+').replaceAll('_','/')))
    return valid(data) ? data : null
  } catch {
    return null
  }
}
