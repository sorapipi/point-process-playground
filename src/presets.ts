import type { Kernel, Model } from './engine/kernels'

export const kernels = {
  exponential: { kind: 'exponential', alpha: 0.9, beta: 1.2 },
  power: { kind: 'power', c: 0.75, tau0: 1, p: 2 },
  erlang: { kind: 'erlang', alpha: 0.75, beta: 1.5 },
} satisfies Record<Kernel['kind'], Kernel>

const initial: Model = { T: 60, mu: 0.35, kernel: kernels.exponential, link: 'linear' }

export const presets: Record<string, Model> = {
  'Poisson Baseline': { ...initial, mu: 0.8, kernel: { ...kernels.exponential, alpha: 0 } },
  'Bursty Hawkes': initial,
  'Near-Critical Avalanche': { ...initial, kernel: { ...kernels.exponential, alpha: 1.15 } },
  'Delayed Ripple (Erlang-2)': { ...initial, kernel: kernels.erlang },
  'Self-Inhibitory Refractory': { ...initial, mu: 1.5, kernel: { ...kernels.exponential, alpha: -2 } },
}

export const defaultPreset = 'Bursty Hawkes'
