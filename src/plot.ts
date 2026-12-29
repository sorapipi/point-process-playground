import { lineage, type Point } from './engine/simulate1d'
import type { Result } from './simulation.worker'

const indigo = '#5146e5', teal = '#099e96', amber = '#e99611', coral = '#ee665a'
const label = '#667189'
const mono = '11px "JetBrains Mono Variable", monospace'

export function geometry(width: number, height: number, T: number, tree: boolean) {
  const left = 40, right = width - 19, bottom = height - 36
  const rug = bottom - (tree ? 69 : 13)
  const zero = rug - 26
  const x = (t: number) => left + (right - left) * t / T
  const time = (px: number) => (px - left) * T / (right - left)
  return { left, right, bottom, rug, zero, x, time }
}

function tickStep(size: number) {
  const decade = 10 ** Math.floor(Math.log10(size))
  return ([1, 2, 2.5, 5, 10].find(v => v * decade >= size) ?? 10) * decade
}

export function draw(canvas: HTMLCanvasElement, result: Result, tree: boolean, selected?: Point) {
  const ctx = canvas.getContext('2d')!
  const { width, height } = canvas.getBoundingClientRect()
  if (width < 100 || height < 100) return
  const dpr = window.devicePixelRatio || 1
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const { events, config: { T, mu }, curve, hasTree } = result
  const { left, right, zero, x, rug, bottom } = geometry(width, height, T, tree)
  const peak = curve.reduce((a, b) => Math.max(a, b.value), mu)
  const step = tickStep(Math.max(0.1, peak) / 5)
  const top = step * Math.max(1, Math.ceil(peak / step))
  const y = (v: number) => zero - (zero - 13) * v / top
  const xt = tickStep(T / Math.max(2, Math.floor((right - left) / 64)))
  function line(x1: number, y1: number, x2: number, y2: number, color: string, weight = 1) {
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.lineWidth = weight
    ctx.strokeStyle = color
    ctx.stroke()
  }
  ctx.font = mono
  ctx.fillStyle = label
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let i = 0; i <= Math.round(top / step); i++) {
    const v = i * step
    line(left, y(v), right, y(v), '#e7e9f1')
    ctx.fillText(String(+v.toFixed(3)), left - 10, y(v))
  }
  ctx.textAlign = 'center'
  for (let i = 0; i <= Math.floor(T / xt); i++) {
    const px = x(i * xt)
    line(px, 13, px, bottom, '#eff0f6')
    ctx.fillText(String(i * xt), px, bottom + 13)
  }
  ctx.font = '12px "Inter Variable", sans-serif'
  ctx.fillText('Time (t)', (left + right) / 2, height - 5)

  const path = new Path2D()
  curve.forEach(({ time, value }) => path.lineTo(x(time), y(value)))
  const area = new Path2D(path)
  area.lineTo(right, y(mu))
  area.lineTo(left, y(mu))
  area.closePath()
  function fill(from: number, to: number, strong: string, light: string) {
    if (from === to) return
    ctx.save()
    ctx.beginPath()
    ctx.rect(left, from, right - left, to - from)
    ctx.clip()
    const gradient = ctx.createLinearGradient(0, from, 0, to)
    gradient.addColorStop(0, strong)
    gradient.addColorStop(1, light)
    ctx.fillStyle = gradient
    ctx.fill(area)
    ctx.restore()
  }
  fill(13, y(mu), '#7465f877', '#7365fa19')
  fill(zero, y(mu), '#fa796666', '#fa79661f')
  ctx.setLineDash([5, 4])
  line(left, y(mu), right, y(mu), '#8590a7', 1.35)
  ctx.setLineDash([])
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  const k = result.config.kernel
  ctx.strokeStyle = result.config.link === 'linear' && k.kind === 'exponential' && k.alpha < 0 ? coral : indigo
  ctx.stroke(path)
  const group = selected ? lineage(events, selected.id) : undefined
  line(left, rug, right, rug, '#d8dce9')
  if (tree) {
    const byId = new Map(events.map(e => [e.id, e]))
    for (const e of events) {
      if (e.parentId === null) continue
      const from = x(byId.get(e.parentId)!.time), to = x(e.time)
      const active = group?.has(e.id) && group.has(e.parentId)
      const depth = Math.min(78, 6 + 7.1 * Math.sqrt(to - from))
      ctx.beginPath()
      ctx.moveTo(from, rug)
      ctx.bezierCurveTo(from, rug + depth, to, rug + depth, to, rug)
      ctx.strokeStyle = group ? active ? indigo : '#e8e7fa' : '#8980edbc'
      ctx.lineWidth = active ? 2.4 : 1.35
      ctx.stroke()
    }
  }
  for (const e of events) {
    const px = x(e.time)
    const color = e.shock ? amber : e.parentId === null ? indigo : teal
    if (e.shock || group?.has(e.id)) {
      ctx.setLineDash([3, 4])
      line(px, 12, px, rug, color + (e.shock ? 'ed' : '65'))
      ctx.setLineDash([])
    }
    ctx.globalAlpha = !group || group.has(e.id) ? 1 : 0.22
    line(px, rug - 15, px, rug - 3, color, 1.7)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(px, rug, e.id === selected?.id ? 6 : e.shock ? 5 : 3.5, 0, 2 * Math.PI)
    ctx.fill()
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 0.9
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (selected) {
    const px = x(selected.time)
    const name = selected.shock ? 'Shock' : !hasTree ? 'Event' : selected.parentId === null ? 'Immigrant' : 'Offspring'
    const message = name + '  ·  t = ' + selected.time.toFixed(2)
    const detail = hasTree ? 'Generation ' + selected.generation + '  ·  Cluster ' + selected.clusterId : 'Event #' + selected.id
    ctx.font = '12px "Inter Variable", sans-serif'
    const w = Math.max(ctx.measureText(message).width, ctx.measureText(detail).width) + 25
    const bx = Math.max(0, Math.min(width - w, px - w / 2))
    ctx.fillStyle = '#1e2440f5'
    ctx.beginPath()
    ctx.roundRect(bx, rug - 82, w, 55, 7)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.fillText(message, bx + w / 2, rug - 65)
    ctx.fillStyle = '#d4d6ee'
    ctx.fillText(detail, bx + w / 2, rug - 45)
  }
}
