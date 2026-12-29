import { useId } from 'react'

export type Pair = [target: number, source: number]
export const colors = ['#5348e5', '#098e88', '#cc800c', '#b04686']
export const names = ['X', 'Y', 'Z', 'W']

interface Props {
  A: number[][]
  labels?: string[]
  hidden?: boolean
  spurious?: boolean[][]
  selected?: Pair
  focus?: (p: Pair) => void
  description: string
}

const positions = [
  [[100,115],[300,115]],
  [[91,166],[309,166],[200,69]],
  [[93,51],[307,51],[307,179],[93,179]],
]

/** Place endpoints on node rims. Opposing directions bow to opposite
 * sides of their chord. Self-links loop out toward the nearest margin. */
function geometry(points: number[][], i: number, j: number, reciprocal: boolean) {
  const [x,y] = points[j], [u,v] = points[i]
  if (i === j) {
    const dx = x === 200 ? 0 : x < 200 ? -1 : 1, dy = dx ? 0 : -1
    const at = (a: number, b: number) => [x + a * dx - b * dy, y + a * dy + b * dx]
    return { d: `M${at(14,-16)}C${at(74,-57)} ${at(74,57)} ${at(16,18)}`, label: at(58,0) }
  }
  const dx = u - x, dy = v - y, length = Math.hypot(dx, dy)
  const outward = (i - j + 3) % 3 === 1 ? -1 : 1
  const bow = points.length === 2 ? 71 : points.length === 4 ? 41 : reciprocal ? 38 : 36 * outward
  const cx = (x + u) / 2 + dy * bow / length, cy = (y + v) / 2 - dx * bow / length
  const r = Math.hypot(length / 2, bow)
  const start = [x + (cx - x) * 22 / r, y + (cy - y) * 22 / r]
  const end = [u + (cx - u) * 25 / r, v + (cy - v) * 25 / r]
  return { d: `M${start}Q${cx},${cy} ${end}`,
    label: [(start[0] + 2 * cx + end[0]) / 4, (start[1] + 2 * cy + end[1]) / 4] }
}

export function Network({ A, labels = names, hidden, spurious, selected, focus, description }: Props) {
  const id = useId()
  const points = positions[A.length - 2]
  const inks = { plus: colors[0], minus: '#e15c52', latent: colors[2], warning: '#d23c39' }
  return <svg className="network" viewBox="0 0 400 230" aria-label={description} role={focus ? 'group' : 'img'}>
    <defs>
      {Object.entries(inks).map(([key, color]) =>
        <marker id={id + key} key={key} markerWidth="13" markerHeight="16" refX="11" refY="8"
          orient="auto" markerUnits="userSpaceOnUse">
          {key === 'minus' ? <path d="M10 0V16" stroke={color} strokeWidth="3.5"/> :
            <path d="M0 1L12 8L0 15L2 8Z" fill={color}/>}
        </marker>)}
    </defs>
    {A.map((row, i) => row.map((weight, j) => {
      if (!weight) return null
      const { d, label: [x,y] } = geometry(points, i, j, !!A[j][i])
      const active = selected?.[0] === i && selected[1] === j
      const key = spurious?.[i][j] ? 'warning' : weight < 0 ? 'minus' :
        !focus && j === 2 ? 'latent' : 'plus'
      const color = inks[key]
      const latent = hidden && j === 2
      const text = labels[j] + ' → ' + labels[i]
      const value = labels[j] === 'μ(t)' ? (i ? 'lag' : 'wave') : weight.toFixed(2)
      return <g key={i + '-' + j} opacity={latent ? 0.55 : 1} className={focus ? 'select-edge' : ''}
        role={focus ? 'button' : undefined} tabIndex={focus ? 0 : undefined}
        aria-label={text + ' ' + value} aria-pressed={focus ? active : undefined}
        onClick={() => focus?.([i,j])} onKeyDown={e => {
          if (focus && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); focus([i,j]) }
        }}>
        <title>{text} · {value}</title>
        <path d={d} stroke={color} opacity={active ? 0.14 : 0} strokeWidth="15" fill="none" className="halo"/>
        <path d={d} stroke={color} fill="none" strokeWidth={1.3 + 4 * Math.abs(weight)}
          strokeDasharray={weight < 0 || latent ? '7 5' : undefined} markerEnd={`url(#${id + key})`}/>
        <rect x={x-24} y={y-10} width="48" height="20" rx="5" fill={active ? color : 'white'}/>
        <text x={x} y={y+4} fill={active ? 'white' : color}>{value}</text>
      </g>
    }))}
    {points.map(([x,y], i) => <g key={i} opacity={hidden && i === 2 ? 0.6 : 1}>
      <circle cx={x} cy={y} r="21" fill={colors[i] + '11'} stroke={colors[i]} strokeWidth="2"
        strokeDasharray={hidden && i === 2 ? '4 3' : undefined}/>
      <text x={x} y={y+5} fill={colors[i]} className="node-name">{labels[i]}</text>
    </g>)}
  </svg>
}
