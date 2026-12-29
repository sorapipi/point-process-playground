import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../prng'
import { branchingRatio, g, G, offspringDelay, phi, type Kernel } from '../kernels'
import { simulate1d, upperBound, intensity, intensityCurve, intensitySweep, lineage, type Config, type Point } from '../simulate1d'
import { compensator, diagnostics, ksTest } from '../diagnostics'

const exponential = { kind: 'exponential', alpha: 0.6, beta: 1.5 } as const
const power = { kind: 'power', c: 0.75, tau0: 0.8, p: 2 } as const
const erlang = { kind: 'erlang', alpha: 0.7, beta: 2 } as const
const kernels: Kernel[] = [exponential, power, erlang]
const base: Config = { kernel: exponential, T: 500, mu: 0.5, link: 'linear', seed: 42 }
const seeds = Array.from({ length: 40 }, (_, i) => i + 1)
function point(time: number, id = 0): Point {
  return { id, time, parentId: null, clusterId: id, generation: 0, shock: false }
}

describe('sampling', () => {
  it('uses repeatable, open-interval uniforms and both Poisson branches', () => {
    const a = mulberry32(42), b = mulberry32(42)
    const draws = (r: typeof a) => Array.from({ length: 500 }, () => r.uniform())
    const u = draws(a)
    expect(u).toEqual(draws(b))
    expect(u.every(x => x > 0 && x < 1)).toBe(true)
    expect(a.poisson(0)).toBe(0)
    for (const mean of [2, 100]) {
      const x = Array.from({ length: 10000 }, () => a.poisson(mean))
      expect(Math.abs(x.reduce((s, v) => s + v, 0) / x.length - mean)).toBeLessThan(0.05 * mean)
    }
    expect(() => a.exponential(0)).toThrow()
  })
  it.each(kernels)('inverts the finite-window $kind integral', k => {
    const t = 1.23, h = 1e-5
    expect(G(k, 0)).toBe(0)
    expect(g(k, -1)).toBe(0)
    expect((G(k, t+h) - G(k, t-h)) / (2*h)).toBeCloseTo(g(k, t), 8)
    expect(G(k, 1e8)).toBeCloseTo(branchingRatio(k), 7)
    expect(offspringDelay(k, G(k, t), 10)).toBeCloseTo(t, 10)
  })
  it('validates parameters and uses a stable softplus', () => {
    expect(() => simulate1d({ ...base, kernel: { ...power, p: 1 } })).toThrow()
    expect(() => simulate1d({ ...base, kernel: { ...erlang, alpha: -1 } })).toThrow()
    expect(phi('softplus', 1000)).toBe(1000)
    expect(phi('softplus', -1000)).toBe(0)
  })
})

describe('point process', () => {
  it.each(kernels)('matches direct $kind sums throughout a history sweep', kernel => {
    const m = { ...base, kernel, link: 'softplus' as const }
    const history = [0, 1, 1, 1.01, 3, 7, 30].map(point)
    const sweep = intensitySweep(m, history)
    for (const [i, e] of history.entries()) {
      sweep.advance()
      for (const lag of [0, 2, 0.01, 1]) {
        expect(sweep.at(e.time + lag)).toBeCloseTo(intensity(m, history, e.time + lag, i + 1), 12)
      }
    }
  })
  it('replays shock-driven thinning without mutating the caller’s times', () => {
    const manualShocks = [30, 12, 12, 0]
    const m = { ...base, T: 50, manualShocks, link: 'softplus' as const }
    const result = simulate1d(m)
    expect(simulate1d(m)).toEqual(result)
    expect(result.events.filter(e => e.shock).map(e => e.time)).toEqual([0, 12, 12, 30])
    expect(manualShocks).toEqual([30, 12, 12, 0])
  })
  it.each(kernels)('replays seeds and preserves $kind trees', kernel => {
    for (const manualShocks of [[], [10, 20]]) {
      const config = { ...base, T: 100, kernel, manualShocks }
      const { events, method } = simulate1d(config)
      expect(events).toEqual(simulate1d(config).events)
      expect(method).toBe(manualShocks.length ? 'thinning' : 'branching')
      const byId = new Map(events.map(e => [e.id, e]))
      expect(byId.size).toBe(events.length)
      expect(events.some(e => e.parentId !== null)).toBe(true)
      for (const e of events) {
        if (e.parentId === null) {
          expect([e.generation, e.clusterId]).toEqual([0, e.id])
        } else {
          const p = byId.get(e.parentId)!
          expect(p.time).toBeLessThan(e.time)
          expect([e.generation, e.clusterId]).toEqual([p.generation + 1, p.clusterId])
        }
      }
    }
  })
  it('matches the subcritical stationary rate across 40 seeds', () => {
    const mean = seeds.reduce((s, seed) => s + simulate1d({ ...base, seed }).events.length, 0) / seeds.length
    const target = base.mu * base.T / (1 - branchingRatio(exponential))
    console.info('Stationary mean vs target', mean, target)
    expect(Math.abs(mean / target - 1)).toBeLessThan(0.06)
  })
  it('bounds inhibition during recovery and reduces the empirical count', () => {
    const m = { ...base, kernel: { ...exponential, alpha: -1.5 } }
    expect(upperBound(m, [point(0)], 0)).toBe(m.mu)
    let total = 0
    for (const seed of seeds) {
      const { events } = simulate1d({ ...m, seed })
      total += events.length
      expect(intensityCurve(m, events, 300).every(s => Number.isFinite(s.value) && s.value >= 0)).toBe(true)
    }
    console.info('Inhibited mean vs baseline', total / seeds.length, m.mu * m.T)
    expect(total / seeds.length).toBeLessThan(m.mu * m.T)
  })
  it('dominates future Erlang peaks under softplus', () => {
    const m = { ...base, kernel: erlang, link: 'softplus' as const }
    const history = [point(0), point(1), point(1.1)]
    const bound = upperBound(m, history, 1.1)
    for (let t = 1.1; t < 5; t += 0.01) expect(intensity(m, history, t)).toBeLessThanOrEqual(bound)
    expect(simulate1d(m)).toMatchObject({ method: 'thinning', hasTree: false })
  })
  it('caps both simulation modes even in a runaway regime', () => {
    for (const manualShocks of [[], [0]]) {
      const result = simulate1d({ ...base, kernel: { ...exponential, alpha: 4 }, manualShocks })
      expect(result.events).toHaveLength(2000)
      expect(result.truncated).toBe(true)
    }
  })
  it('keeps forced arrivals at zero rate, respects boundaries and preserves jumps', () => {
    const m = { ...base, T: 10, mu: 0, manualShocks: [10, -1, 3.15, 0, 11] }
    const { events } = simulate1d(m)
    expect(events.filter(e => e.shock).map(e => e.time)).toEqual([0, 3.15, 10])
    const jump = intensityCurve(m, [point(3.15)], 10).filter(s => s.time === 3.15)
    expect(jump.map(s => s.value)).toEqual([0, 0.6])
  })
  it('highlights ancestors and descendants without cousins or siblings', () => {
    const events = [null, 0, 0, 1, 2, 3].map((parentId, id) => ({ ...point(id, id), parentId }))
    expect(lineage(events, 1)).toEqual(new Set([0, 1, 3, 5]))
  })
})

describe('time rescaling', () => {
  it('handles both jumps of the CDF and empty samples', () => {
    expect(ksTest([]).pass).toBeNull()
    for (const u of [0.1, 0.9]) expect(ksTest([-Math.log1p(-u)]).d).toBeCloseTo(0.9)
  })
  it('includes shock excitation but excludes forced arrivals from both samples', () => {
    const events = [point(1), { ...point(2, 1), shock: true }, point(3, 2)]
    const fit = diagnostics(base, events)
    expect(fit.model.tau[1]).toBeCloseTo(1 + G(exponential, 2) + G(exponential, 1), 10)
    expect(fit.baseline.pit).toHaveLength(2)
    expect(fit.rate).toBe(2 / base.T)
  })
  it('integrates clipped recovery across its zero crossing', () => {
    const m = { ...base, mu: 1, kernel: { ...exponential, alpha: -2, beta: 1 } }
    const result = compensator(m, [point(0), point(5)])
    expect(result[1]).toBeCloseTo(5 - Math.LN2 + 2 * Math.exp(-5) - 1, 7)
  })
  it.each(kernels)('integrates nonlinear $kind intervals against an independent midpoint sum', kernel => {
    const m = { ...base, kernel, link: 'softplus' as const }
    const history = [point(0)]
    let sum = 0
    for (let i = 0; i < 100000; i++) sum += intensity(m, history, (i + 0.5) / 10000) / 10000
    expect(compensator(m, [...history, point(10)])[1]).toBeCloseTo(sum, 7)
  })
  it('passes calibrated Hawkes and rejects a fitted Poisson model on bursty samples', () => {
    let passes = 0, rejects = 0
    for (const seed of seeds) {
      const m = { ...base, seed, mu: 0.25, kernel: { ...exponential, alpha: 1.125 } }
      const { events, truncated } = simulate1d(m)
      expect(truncated).toBe(false)
      const { model, baseline } = diagnostics(m, events)
      if (model.pass) passes++
      if (!baseline.pass) rejects++
    }
    console.info('Out of 40: model passes, Poisson rejections', passes, rejects)
    expect(passes).toBeGreaterThanOrEqual(34)
    expect(rejects).toBeGreaterThanOrEqual(34)
  })
})
