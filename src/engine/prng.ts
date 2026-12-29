/** Mulberry32, with a half-bin offset to keep both endpoints out of log transforms. */
export function mulberry32(seed: number) {
  if (!Number.isInteger(seed)) throw new RangeError('Expected an integer seed')
  let state = seed >>> 0
  function uniform() {
    state = (state + 0x6d2b79f5) | 0
    let z = Math.imul(state ^ (state >>> 15), state | 1)
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
    return (((z ^ (z >>> 14)) >>> 0) + 0.5) / 4294967296
  }

  function exponential(rate: number) {
    if (!(rate > 0 && Number.isFinite(rate))) throw new RangeError('Invalid rate')
    return -Math.log(uniform()) / rate
  }

  function poisson(lambda: number) {
    if (!(lambda >= 0 && Number.isFinite(lambda))) throw new RangeError('Invalid mean')
    if (lambda >= 30) {
      const z = Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform())
      return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z))
    }
    const stop = Math.exp(-lambda)
    let count = 0
    for (let product = uniform(); product > stop; product *= uniform()) count++
    return count
  }
  return { uniform, exponential, poisson }
}
