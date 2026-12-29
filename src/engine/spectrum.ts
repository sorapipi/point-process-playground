// Real double-shift QR. At these sizes we can form the shift polynomial
// explicitly. Similarity by orthogonal reflectors keeps complex pairs intact.
type Matrix = number[][]

function reflect(B: Matrix, v: number[], left: boolean) {
  for (let i = 0; i < B.length; i++) {
    let dot = 0
    for (let j = 0; j < v.length; j++) dot += v[j] * (left ? B[j][i] : B[i][j])
    for (let j = 0; j < v.length; j++) {
      if (left) B[j][i] -= 2 * v[j] * dot
      else B[i][j] -= 2 * v[j] * dot
    }
  }
}

function eliminate(H: Matrix, B: Matrix, col: number, start: number) {
  const v = B.map((row, i) => i < start ? 0 : row[col])
  if (v.slice(start + 1).every(x => x === 0)) return
  v[start] += (v[start] < 0 ? -1 : 1) * Math.hypot(...v)
  const length = Math.hypot(...v)
  for (let i = start; i < v.length; i++) v[i] /= length
  if (B !== H) reflect(B, v, true)
  reflect(H, v, true)
  reflect(H, v, false)
}

function radius(H: Matrix): number {
  const n = H.length, k = n - 1
  if (n === 1) return Math.abs(H[0][0])
  if (n === 2) {
    const [[a,b],[c,d]] = H
    const mid = (a + d) / 2, delta = ((a - d) / 2) ** 2 + b * c
    return delta < 0 ? Math.sqrt(mid * mid - delta) : Math.abs(mid) + Math.sqrt(delta)
  }
  for (let j = 0; j < n - 2; j++) eliminate(H, H, j, j + 1)
  for (let step = 0; step < 256; step++) {
    for (let i = 1; i < n; i++) {
      if (Math.abs(H[i][i-1]) <= 1e-14 * (Math.abs(H[i][i]) + Math.abs(H[i-1][i-1]) + 1)) {
        return Math.max(radius(H.slice(0, i).map(r => r.slice(0, i))),
          radius(H.slice(i).map(r => r.slice(i))))
      }
    }
    const a = H[k-1][k-1], d = H[k][k]
    // An occasional exceptional shift breaks symmetric cycles.
    const shift = d + Math.abs(H[k][k-1])
    const exceptional = step % 12 === 11
    const trace = exceptional ? 2 * shift : a + d
    const det = exceptional ? shift ** 2 : a * d - H[k-1][k] * H[k][k-1]
    const B = H.map((row, i) => row.map((x, j) =>
      row.reduce((s, y, l) => s + y * H[l][j], 0) - trace * x + (i === j ? det : 0)))
    for (let j = 0; j < k; j++) eliminate(H, B, j, j)
    for (let i = 2; i < n; i++) H[i].fill(0, 0, i - 1)
  }
  throw new Error('QR failed to converge')
}

export function spectralRadius(A: Matrix) {
  if (A.length < 2 || A.length > 4 || A.some(r => r.length !== A.length || !r.every(Number.isFinite))) {
    throw new RangeError('Expected a finite square matrix of order 2–4')
  }
  // Permute conceptually into block triangular form first. Feed-forward
  // edges cannot affect eigenvalues and can badly condition repeated zeros.
  const reach = A.map((row,i) => row.map((x,j) => i === j || x !== 0))
  for (let k = 0; k < A.length; k++) {
    for (const row of reach) {
      if (row[k]) reach[k].forEach((connected,j) => row[j] ||= connected)
    }
  }
  let rhoA = 0, rhoAbsA = 0
  for (let i = 0; i < A.length; i++) {
    const block = A.map((_,j) => j).filter(j => reach[i][j] && reach[j][i])
    if (block[0] !== i) continue
    const B = block.map(r => block.map(c => A[r][c]))
    const scale = Math.max(...B.flat().map(Math.abs)) || 1
    const scaled = B.map(row => row.map(x => x / scale))
    rhoAbsA = Math.max(rhoAbsA, scale * radius(scaled.map(row => row.map(Math.abs))))
    rhoA = Math.max(rhoA, scale * radius(scaled))
  }
  return { rhoA, rhoAbsA }
}
