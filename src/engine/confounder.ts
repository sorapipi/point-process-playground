import { estimatorEm, type Background } from './estimatorEm'
import { thin, tracks, type Process } from './simulateMulti'

export interface ConfounderConfig {
  mechanism: 'latent' | 'wave'
  seed: number
  T: number
  direct: number
  mu: number
  muZ: number
  selfZ: number
  xz: number
  yz: number
  lag: number
  amp: number
  period: number
  phaseLag: number
  reveal: boolean
}

export const classic: ConfounderConfig = {
  mechanism: 'latent', seed: 101, T: 250, direct: 0, mu: 0.08,
  muZ: 0.8, selfZ: 0.45, xz: 0.7, yz: 0.7, lag: 1,
  amp: 0.95, period: 12, phaseLag: 2, reveal: false,
}

function waveShape({ amp, period, phaseLag }: ConfounderConfig): Background {
  const omega = 2 * Math.PI / period
  const angle = (i: number, t: number) => omega * (t - i * phaseLag)
  return {
    value: (i, t) => 1 + amp * Math.sin(angle(i, t)),
    integral: (i, T) => T + amp * (Math.cos(angle(i, 0)) - Math.cos(angle(i, T))) / omega,
  }
}

function processFor(c: ConfounderConfig): Process {
  const wave = c.mechanism === 'wave'
  const shape = waveShape(c)
  const beta = 1 / c.lag
  let last = 0, direct = 0, fast = 0, self = 0, mass = 0, moment = 0
  return {
    size: wave ? 2 : 3,
    rate(i, t, bound) {
      const dt = t - last
      const xy = i === 1 ? c.direct * direct * Math.exp(-2 * dt) : 0
      if (wave) return c.mu * (bound ? 1 + c.amp : shape.value(i, t)) + xy
      if (i === 2) return c.muZ + c.selfZ * self * Math.exp(-2 * dt)
      if (i === 0) return c.mu + c.xz * fast * Math.exp(-4 * dt)
      // Maximize the entire delayed response over future lags. The
      // direct exponential is bounded separately at the current time.
      const u = bound && mass ? Math.max(dt, c.lag - moment / mass) : dt
      return c.mu + xy + c.yz * beta ** 2 * (moment + u * mass) * Math.exp(-beta * u)
    },
    advance(t, node) {
      const dt = t - last, z = Number(node === 2)
      direct = direct * Math.exp(-2 * dt) + (node === 0 ? 2 : 0)
      fast = fast * Math.exp(-4 * dt) + 4 * z
      self = self * Math.exp(-2 * dt) + 2 * z
      moment = (moment + dt * mass) * Math.exp(-beta * dt)
      mass = mass * Math.exp(-beta * dt) + z
      last = t
    },
  }
}

export function simulateConfounder(c: ConfounderConfig) {
  const { T, seed, reveal } = c
  const wave = c.mechanism === 'wave'
  if (![T, c.period, c.lag].every(x => x > 0 && Number.isFinite(x)) ||
    ![c.mu, c.muZ, c.selfZ, c.direct, c.xz, c.yz, c.amp].every(x => x >= 0 && Number.isFinite(x)) ||
    c.amp > 1 || !Number.isFinite(c.phaseLag)) throw new RangeError('Invalid confounder parameters')
  const { events, truncated } = thin(processFor(c), T, seed, 12000)
  if (truncated) throw new RangeError('Sample too large to fit. Reduce the horizon or excitation.')
  const xy = events.filter(e => e.node < 2)
  const observed = estimatorEm(xy, 2, T)
  const full = !reveal ? null : wave ? estimatorEm(xy, 2, T, waveShape(c)) : estimatorEm(events, 3, T)
  return { events, observed, full, tracks: tracks(processFor(c), events, T, false).slice(0, reveal ? 3 : 2) }
}
