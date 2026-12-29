import { describe, expect, it } from 'vitest'
import { evaluateSpatialField, marginalTimeline, simulateSpatiotemporal, type SpatialConfig } from '../simulateSpatiotemporal'
import { csvFit, parseTimestamps } from '../csvFit'
import { bases } from '../estimatorEm'
import { simulate1d } from '../simulate1d'
import { classic } from '../confounder'
import { decodeState, encodeState, type Shared } from '../../urlState'
import { eventsCsv } from '../../exportUtils'

const model = { T: 60, mu0: 1.6, background: 'fault', n: 0.72, beta: 1.4, sigma: 0.045 } as const
const config: SpatialConfig = { ...model, seed: 101 }
const shock = { time: 5, x: 0.4, y: 0.6 }

describe('spatial branching', () => {
  it('replays a seed, changes with the seed and caps explosive samples', () => {
    const sample = simulateSpatiotemporal(config)
    expect(simulateSpatiotemporal(config)).toEqual(sample)
    expect(simulateSpatiotemporal({ ...config, seed: 42 })).not.toEqual(sample)
    const capped = simulateSpatiotemporal({ ...config, n: 5 })
    expect(capped.truncated).toBe(true)
    expect(capped.events).toHaveLength(1500)
  })

  it('recovers the homogeneous Poisson count mean and variance at n=0', () => {
    const counts = Array.from({ length: 500 }, (_, seed) =>
      simulateSpatiotemporal({ ...config, background: 'uniform', n: 0, seed }).events.length)
    const mean = counts.reduce((a,b) => a+b) / counts.length
    const variance = counts.reduce((a,b) => a+(b-mean)**2,0) / (counts.length-1)
    expect(Math.abs(mean - model.T * model.mu0)).toBeLessThan(2)
    expect(Math.abs(variance - model.T * model.mu0)).toBeLessThan(22)
  })

  it.each(['uniform','hotspots','fault'] as const)('normalizes %s and preserves spatial genealogy', background => {
    const c = { ...config, background }
    const field = evaluateSpatialField(c,[],0)
    expect(field).toBeInstanceOf(Float32Array)
    expect(field.reduce((s,v) => s+v,0) / 4096).toBeCloseTo(c.mu0, 3)
    const { events } = simulateSpatiotemporal(c)
    const byId = new Map(events.map(e => [e.id,e]))
    expect(byId.size).toBe(events.length)
    for (const [i,e] of events.entries()) {
      expect(e.x >= 0 && e.x <= 1 && e.y >= 0 && e.y <= 1).toBe(true)
      expect(e.time).toBeGreaterThanOrEqual(events[i-1]?.time ?? 0)
      expect(e.time).toBeLessThanOrEqual(c.T)
      if (e.parentId === null) {
        expect(e.clusterId).toBe(e.id)
        expect(e.generation).toBe(0)
      } else {
        const parent = byId.get(e.parentId)!
        expect(parent.time).toBeLessThan(e.time)
        expect(parent.clusterId).toBe(e.clusterId)
        expect(parent.generation + 1).toBe(e.generation)
      }
    }
  })

  it('diffuses farther with a wider Gaussian', () => {
    function distance(sigma: number) {
      const { events } = simulateSpatiotemporal({ ...config, sigma, T: 180 })
      const byId = new Map(events.map(e => [e.id,e]))
      const children = events.filter(e => e.parentId !== null)
      expect(children.length).toBeGreaterThan(100)
      return children.reduce((s,e) => {
        const parent = byId.get(e.parentId!)!
        return s + Math.hypot(e.x-parent.x, e.y-parent.y)
      },0) / children.length
    }
    expect(distance(0.03)).toBeLessThan(distance(0.15) / 3)
  })

  it('seeds local descendants without redrawing endogenous arrivals', () => {
    const c = { ...config, mu0: 0, manualShocks: [shock], sigma: 0.02, n: 4, T: 6 }
    const { events } = simulateSpatiotemporal(c)
    expect(events[0]).toMatchObject({ ...shock, parentId: null, shock: true })
    expect(events.some(e => e.parentId === events[0].id && e.time > shock.time &&
      Math.hypot(e.x-shock.x, e.y-shock.y) < 0.06)).toBe(true)
    const prior = (c: SpatialConfig) => simulateSpatiotemporal(c).events.filter(e => e.time < shock.time)
      .map(({ time,x,y }) => [time,x,y])
    expect(prior({ ...config, manualShocks: [shock] })).toEqual(prior(config))
  })

  it('uses left limits, normalized jumps and the temporal activity cutoff', () => {
    const c = { ...config, background: 'uniform' as const, beta: 1, T: 20 }
    const source = [{ x: 0.5, y: 0.5, time: 1 }]
    const field = (t: number) => evaluateSpatialField(c,source,t,3)[4]
    expect(field(1)).toBeCloseTo(c.mu0)
    expect(field(2)).toBeCloseTo(c.mu0 + c.n / Math.E / (2*Math.PI*c.sigma**2), 4)
    expect(field(11)).toBeCloseTo(c.mu0,6)
    const curve = marginalTimeline(c,source,20)
    expect(curve[1].value).toBe(c.mu0)
    expect(curve[2].value).toBeCloseTo(c.mu0+c.n/Math.E,12)
  })
})

describe('local timestamp diagnostics', () => {
  it('accepts a header, whitespace, quotes, signed times and unsorted data', () => {
    expect(parseTimestamps('\uFEFF timestamp \r\n 2.5 \n\n -1\n "1e0"\n')).toEqual({
      times: [0,2,3.5], T: 3.5, origin: -1, truncated: false,
    })
    expect(parseTimestamps('1\n3\n2').times).toEqual([0,1,2])
    for (const bad of ['time\n1','1\n1','1\n2,x','1\n2\nNaN','t,n\n1,2','1\nInfinity']) {
      expect(() => parseTimestamps(bad)).toThrow()
    }
  })
  it('retains the earliest 5,000 timestamps and reports truncation', () => {
    const data = parseTimestamps(Array.from({ length: 5001 }, (_,i) => 5000-i).join('\n'))
    expect(data.truncated).toBe(true)
    expect(data.T).toBe(4999)
  })
  it.each([true,false])('distinguishes seeded arrivals (bursty=%s)', bursty => {
    const { events } = simulate1d({ T: 300, seed: 101, link: 'linear', mu: bursty ? 0.23 : 0.9,
      kernel: { kind: 'exponential', alpha: bursty ? 1.6 : 0, beta: 2 } })
    const fit = csvFit(events.map(e => e.time).join('\n'))
    expect(fit.rate).toBeCloseTo(events.length / fit.T)
    expect(fit.model.cdf).toHaveLength(events.length-1)
    expect(fit.baseline.cdf).toHaveLength(events.length-1)
    if (bursty) {
      expect(fit.n).toBeGreaterThan(0.3)
      expect(fit.pValue).toBeLessThan(0.01)
    } else {
      expect(fit.n < 0.15 || fit.pValue > 0.05).toBe(true)
      expect(fit.pValue).toBeGreaterThan(0.05)
    }
  })
  it('matches direct integrated basis masses including ties', () => {
    const times = [0,0.1,0.1,0.15,1.5,3,9,9.1,9.2]
    const { model, mu, weights } = csvFit(times.join('\n'))
    let sum = 0
    times.slice(1).forEach((t,i) => {
      sum += model.tau[i]
      let direct = mu*t
      times.filter(s => s < t).forEach(s => bases.forEach(({ beta, delayed },m) => {
        const x = beta*(t-s)
        direct += weights[m]*(1-(delayed ? 1+x : 1)*Math.exp(-x))
      }))
      expect(sum).toBeCloseTo(direct,10)
    })
  })
})

describe('share and export', () => {
  const { seed, reveal, ...confounder } = classic
  const labs: Shared[] = [
    { lab: 1, seed, state: { model: { mu: 0.5, T: 20, link: 'linear', kernel: { kind: 'power', c: 1, p: 2, tau0: 1 } },
      manualShocks: [2,3], preset: 0, arcs: false } },
    { lab: 2, seed, state: { model: { mu: [1,1], A: [[0,0.8],[-1,0]], beta: 2, T: 50, link: 'softplus' },
      selected: [1,0], preset: 3 } },
    { lab: 3, seed, state: { model: confounder, reveal: !reveal, preset: 0 } },
    { lab: 4, seed, state: { model, manualShocks: [shock], time: 9.76, speed: 2, arrows: true, preset: 2 } },
  ]
  it.each(labs)('restores Lab $lab', data => {
    const hash = encodeState(data)
    expect(hash).toMatch(/^#s=[\w-]+$/)
    expect(decodeState(hash)).toEqual(data)
  })
  it('rejects malformed hashes, mismatched matrices, invalid ranges and extra properties', () => {
    for (const hash of ['','#s=%%%','#s=a','#s=e30','#s=bnVsbA','#s='+'A'.repeat(200001)]) expect(decodeState(hash)).toBeNull()
    const bad = [
      { ...labs[0], lab: 5 }, { ...labs[0], seed: 1.2 }, { ...labs[3], extra: 1 },
      { ...labs[1], state: { ...labs[1].state, selected: [0,3] } },
      { ...labs[1], state: { ...labs[1].state, model: { ...labs[1].state.model, mu: [1,2,3] } } },
      { ...labs[3], state: { ...labs[3].state, time: 80 } },
      { ...labs[3], state: { ...labs[3].state, model: { ...model, sigma: -1 } } },
    ]
    for (const data of bad) expect(decodeState('#s='+btoa(JSON.stringify(data)).replace(/=+$/,''))).toBeNull()
  })
  it('exports original IDs and full timestamp precision', () => {
    expect(eventsCsv(3,[{ time: 1/3, node: 2 }])).toContain('0,0.3333333333333333,2,Z')
    const { events } = simulateSpatiotemporal({ ...config, mu0: 0, manualShocks: [shock] })
    expect(eventsCsv(4,events)).toContain('0,5,0.4,0.6,,0,0,true')
  })
})
