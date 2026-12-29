import { simulate1d, intensityCurve, type Config } from './engine/simulate1d'
import { diagnostics } from './engine/diagnostics'
import { simulateMulti, type MultiConfig } from './engine/simulateMulti'
import { simulateConfounder, type ConfounderConfig } from './engine/confounder'
import { simulateSpatiotemporal, marginalTimeline, type SpatialConfig } from './engine/simulateSpatiotemporal'
import { csvFit } from './engine/csvFit'

function spatial(config: SpatialConfig) {
  const sample = simulateSpatiotemporal(config)
  return { ...sample, curve: marginalTimeline(config, sample.events) }
}

function univariate(config: Config) {
  const simulation = simulate1d(config)
  const { events, truncated } = simulation
  return {
    ...simulation, config,
    curve: intensityCurve(config, events),
    fit: truncated ? null : diagnostics(config, events),
  }
}

export type Result = ReturnType<typeof univariate>
export interface Inputs {
  univariate: Config
  multivariate: MultiConfig
  confounder: ConfounderConfig
  spatial: SpatialConfig
  csvFit: string
}
export interface Outputs {
  univariate: Result
  multivariate: ReturnType<typeof simulateMulti>
  confounder: ReturnType<typeof simulateConfounder>
  spatial: ReturnType<typeof spatial>
  csvFit: ReturnType<typeof csvFit>
}
type Request = { [K in keyof Inputs]: { id: number; kind: K; config: Inputs[K] } }[keyof Inputs]
export type Reply<K extends keyof Inputs> = { id: number; kind: K } &
  ({ result: Outputs[K] } | { error: string })

function run(request: Request) {
  switch (request.kind) {
    case 'univariate': return univariate(request.config)
    case 'multivariate': return simulateMulti(request.config)
    case 'confounder': return simulateConfounder(request.config)
    case 'spatial': return spatial(request.config)
    case 'csvFit': return csvFit(request.config)
  }
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  const { id, kind } = data
  try {
    self.postMessage({ id, kind, result: run(data) })
  } catch (e) {
    self.postMessage({ id, kind, error: e instanceof Error ? e.message : 'Simulation failed' })
  }
}
