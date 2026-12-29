import { describe, it, expect } from 'vitest'
import { simulateMulti, spectralRadius, type MultiConfig } from '../simulateMulti'
import { bases, estimatorEm, chiSquareTail } from '../estimatorEm'
import { classic, simulateConfounder } from '../confounder'

const config: MultiConfig = { T: 500, seed: 101, mu: [0.7, 0.4], A: [[0.2, 0.1], [0.3, 0.2]], beta: 2, link: 'linear' }

describe('signed network', () => {
  it('replays a seeded network with heterogeneous decay, jumps and separate compensators', () => {
    const c = { ...config, T: 20, beta: [[2, 1], [3, 4]] }
    const run = simulateMulti(c)
    expect(run.events).toEqual(simulateMulti(c).events)
    const first = run.events[0]
    run.tracks.forEach(({ times, curve, fit }, i) => {
      const pair = curve.filter(s => s.time === first.time)
      expect(pair[1].value - pair[0].value).toBeCloseTo(c.A[i][first.node] * c.beta[i][first.node], 12)
      let previous = 0
      times.forEach((t, n) => {
        let integrated = c.mu[i] * t
        for (const e of run.events) {
          if (e.time >= t) break
          integrated += c.A[i][e.node] * (1 - Math.exp(-c.beta[i][e.node] * (t - e.time)))
        }
        expect(fit!.tau[n]).toBeCloseTo(integrated - previous, 7)
        previous = integrated
      })
    })
  })
  it('matches the stationary mean and suppresses the inhibited target', () => {
    const means = [0, 0], rates = [0, 0]
    const target = [0.6 / 0.61, 0.53 / 0.61]
    for (let seed = 1; seed <= 30; seed++) {
      const c = { ...config, seed }
      simulateMulti(c).tracks.forEach((row, i) => means[i] += row.times.length / (30 * c.T))
      for (const [i, weight] of [0, -1.2].entries()) {
        const row = simulateMulti({ ...c, A: [[0,0],[weight,0]] }).tracks[1]
        expect(row.curve.every(s => s.value >= 0 && Number.isFinite(s.value))).toBe(true)
        rates[i] += row.times.length / (30 * c.T)
      }
    }
    console.info('Rates vs stationary prediction', means, target, 'Y before/after inhibition', rates)
    means.forEach((m, i) => expect(Math.abs(m / target[i] - 1)).toBeLessThan(0.05))
    expect(rates[1]).toBeLessThan(rates[0])
  })
  it('caps a runaway process and suppresses incomplete diagnostics', () => {
    const run = simulateMulti({ ...config, A: [[2, 0], [0, 2]], link: 'softplus' })
    expect(run.truncated).toBe(true)
    expect(run.events).toHaveLength(2500)
    expect(run.tracks[0].fit).toBeNull()
  })
  it('resolves real and conjugate eigenpairs through order four', () => {
    const pair = spectralRadius([[1, -2], [2, 1]])
    expect(pair.rhoA).toBeCloseTo(Math.sqrt(5), 12)
    expect(pair.rhoAbsA).toBeCloseTo(3, 12)
    expect(spectralRadius([[0,1,0],[1,0,1],[0,1,0]]).rhoA).toBeCloseTo(Math.SQRT2, 11)
    expect(spectralRadius([[0,0,-8],[1,0,0],[0,1,0]]).rhoA).toBeCloseTo(2, 11)
    expect(spectralRadius([[0,1,0,0],[0,0,1,0],[0,0,0,1],[-1,0,0,0]]).rhoA).toBeCloseTo(1, 11)
  })
  it('keeps feed-forward eigenvalues exactly zero even for a permuted chain', () => {
    const A = [[0,0,0,0],[-1,0,0,1],[-1,-1,0,0],[-1,0,0,0]]
    expect(spectralRadius(A)).toEqual({ rhoA: 0, rhoAbsA: 0 })
  })
})

describe('fixed-basis EM', () => {
  it('agrees with direct finite-window likelihoods at ties and the right boundary', () => {
    const events = [0,0.1,0.1,0.45,0.8,0.99,1].map((time,i) => ({ time, node: i % 2 }))
    const { rows } = estimatorEm(events, 2, 1)
    rows.forEach(({ weights, mu, ll }, i) => {
      let direct = -mu
      for (const { time, node } of events) {
        bases.forEach(({ beta, delayed }, m) => {
          const x = beta * (1 - time)
          direct -= weights[node * bases.length + m] * (1 - (delayed ? 1 + x : 1) * Math.exp(-x))
        })
        if (node !== i) continue
        let lambda = mu
        for (const e of events) {
          if (e.time >= time) break
          bases.forEach(({ beta, delayed }, m) => {
            const x = beta * (time - e.time)
            lambda += weights[e.node * bases.length + m] * beta * (delayed ? x : 1) * Math.exp(-x)
          })
        }
        direct += Math.log(lambda)
      }
      expect(ll).toBeCloseTo(direct, 11)
    })
  })
  it('checks chi-square tails in both gamma branches', () => {
    expect(chiSquareTail(3.841458820694, 1)).toBeCloseTo(0.05, 11)
    expect(chiSquareTail(1, 2)).toBeCloseTo(Math.exp(-0.5), 12)
    expect(chiSquareTail(15.086272469389, 5)).toBeCloseTo(0.01, 11)
  })
  it('ascends every iteration and recovers a one-way network', () => {
    const run = simulateMulti({ ...config, T: 1400, mu: [0.8, 0.25], A: [[0,0],[0.5,0]] })
    expect(run.truncated).toBe(false)
    const { edges, rows, Ahat } = estimatorEm(run.events, 2, 1400)
    for (const { history } of rows) {
      for (let i = 1; i < history.length; i++) expect(history[i]).toBeGreaterThanOrEqual(history[i-1] - 1e-9)
    }
    console.info('Ahat', Ahat, 'forward p', edges[1][0].pValue)
    expect(Math.abs(Ahat[1][0] - 0.5)).toBeLessThan(0.08)
    expect(Ahat[0][1]).toBeLessThan(0.08)
    expect(edges[1][0].pValue).toBeLessThan(0.001)
  })
  it('exposes the spurious edge when Z is omitted and explains it when revealed', () => {
    const c = { ...classic, seed: 101, direct: 0, T: 250, xz: 0.7, yz: 0.7 }
    const { observed, full, tracks } = simulateConfounder({ ...c, reveal: true })
    const longer = simulateConfounder({ ...c, T: 400 })
    expect(longer.tracks).toHaveLength(2)
    longer.tracks.forEach(({ times }, i) => expect(times.filter(t => t <= c.T)).toEqual(tracks[i].times))
    expect(longer.observed.edges[1][0].pValue).toBeLessThan(observed.edges[1][0].pValue)
    console.info('T=400', longer.observed.edges[1][0])
    console.info('Hidden vs revealed', observed.edges[1][0], full!.edges[1][0], full!.Ahat)
    expect(observed.Ahat[1][0]).toBeGreaterThan(0.15)
    expect(observed.edges[1][0].pValue).toBeLessThan(0.01)
    expect(full!.Ahat[1][0]).toBeLessThan(0.08)
    expect(full!.Ahat[0][2]).toBeGreaterThan(0.5)
    expect(full!.Ahat[1][2]).toBeGreaterThan(0.5)
  })
  it('retains genuine direct excitation after conditioning on Z', () => {
    const { full } = simulateConfounder({ ...classic, direct: 0.5, reveal: true })
    console.info('Conditioned direct effect', full!.edges[1][0])
    expect(full!.Ahat[1][0]).toBeGreaterThan(0.3)
    expect(full!.edges[1][0].pValue).toBeLessThan(0.01)
  })
  it('fits known phase-shifted baseline shapes without changing the events', () => {
    const c = { ...classic, mechanism: 'wave' as const, mu: 1.4, reveal: true }
    const { observed, full, tracks } = simulateConfounder(c)
    console.info('Wave', observed.edges[1][0], full!.edges[1][0])
    expect(tracks[0].times).toEqual(simulateConfounder({ ...c, reveal: false }).tracks[0].times)
    expect(observed.edges[1][0].pValue).toBeLessThan(0.01)
    expect(full!.edges[1][0].pValue).toBeGreaterThan(0.05)
    expect(full!.Ahat[1][0]).toBeLessThan(0.1)
  })
})
