export type Kernel =
  | { kind: 'exponential'; alpha: number; beta: number }
  | { kind: 'power'; c: number; tau0: number; p: number }
  | { kind: 'erlang'; alpha: number; beta: number }

export type Link = 'linear' | 'softplus'

export interface Model {
  mu: number
  kernel: Kernel
  link: Link
  T: number
}

export function validate({ mu, T, kernel: k }: Model) {
  const valid = k.kind === 'power'
    ? k.c >= 0 && k.tau0 > 0 && k.p > 1
    : k.beta > 0 && (k.kind === 'exponential' || k.alpha >= 0)
  if (!valid || !(mu >= 0 && T > 0) ||
      ![mu, T, ...Object.values(k).filter(v => typeof v === 'number')].every(Number.isFinite)) {
    throw new RangeError('Invalid model parameters')
  }
}

export function phi(link: Link, x: number) {
  return Math.max(0, x) + (link === 'softplus' ? Math.log1p(Math.exp(-Math.abs(x))) : 0)
}

export function branchingRatio(k: Kernel) {
  switch (k.kind) {
    case 'exponential': return k.alpha / k.beta
    case 'power': return k.c * k.tau0 / (k.p - 1)
    case 'erlang': return k.alpha
  }
}

export function g(k: Kernel, age: number) {
  if (age < 0) return 0
  switch (k.kind) {
    case 'exponential': return k.alpha * Math.exp(-k.beta * age)
    case 'power': {
      const u = 1 + age / k.tau0
      return k.p === 2 ? k.c / (u * u) : k.c * u ** -k.p
    }
    case 'erlang': return k.alpha * k.beta ** 2 * age * Math.exp(-k.beta * age)
  }
}

export function G(k: Kernel, age: number) {
  if (age <= 0) return 0
  switch (k.kind) {
    case 'exponential': return -k.alpha / k.beta * Math.expm1(-k.beta * age)
    case 'power': return -branchingRatio(k) * Math.expm1((1 - k.p) * Math.log1p(age / k.tau0))
    case 'erlang': {
      const x = k.beta * age
      return k.alpha * (-Math.expm1(-x) - x * Math.exp(-x))
    }
  }
}

/** Solve G(delay) = mass in the remaining observation window. */
export function offspringDelay(k: Kernel, mass: number, window: number) {
  const logTail = Math.log1p(-mass / branchingRatio(k))
  if (k.kind === 'power') return k.tau0 * Math.expm1(-logTail / (k.p - 1))
  if (k.kind === 'exponential') return -logTail / k.beta
  let lo = 0, hi = window
  for (let i = 0; i < 54; i++) {
    const mid = (lo + hi) / 2
    if (G(k, mid) < mass) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}
