import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import { Activity } from 'lucide-react'
import { colors, names } from './Network'
import type { Outputs } from './simulation.worker'

const Equation = lazy(() => import('./Equation'))
type Series = Outputs['multivariate']['tracks']
const left = 62, margin = 26

function paint(canvas: HTMLCanvasElement, tracks: Series, T: number, cursor?: number) {
  const { width, height } = canvas.getBoundingClientRect()
  if (width < 110) return
  const ctx = canvas.getContext('2d')!
  const dpr = window.devicePixelRatio || 1
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  ctx.scale(dpr, dpr)
  const right = width - margin, span = right - left
  const h = (height - 38) / tracks.length
  const x = (t: number) => left + span * t / T
  ctx.font = '11px "JetBrains Mono Variable", monospace'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  function line(x1: number, y1: number, x2: number, y2: number, color: string, size = 1) {
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.strokeStyle = color
    ctx.lineWidth = size
    ctx.stroke()
  }
  const ticks = width < 520 ? 4 : 8
  for (let j = 0; j <= ticks; j++) {
    const t = T * j / ticks
    line(x(t), 9, x(t), height - 35, '#eceef6')
    ctx.fillStyle = '#69758b'
    ctx.fillText(String(+t.toFixed(1)), x(t), height - 17)
  }
  tracks.forEach(({ times, curve }, i) => {
    const ink = colors[i], top = i * h + 10, floor = top + h - 39
    const peak = Math.max(1, Math.ceil(curve.reduce((v, s) => Math.max(v, s.value), 0)))
    const y = (v: number) => floor - (floor - top) * v / peak
    ctx.fillStyle = '#69758b'
    ctx.fillText(String(peak), left - 13, top + 1)
    ctx.fillText('0', left - 13, floor)
    ctx.save()
    ctx.fillStyle = ink
    ctx.font = '650 15px "Inter Variable", sans-serif'
    ctx.fillText(names[i], 19, (top + floor) / 2)
    ctx.restore()
    for (const v of [0, 0.5, 1]) line(left, y(v * peak), right, y(v * peak), '#e7eaf3')
    const path = new Path2D()
    for (const s of curve) path.lineTo(x(s.time), y(s.value))
    const fill = new Path2D(path)
    fill.lineTo(right, floor)
    fill.lineTo(left, floor)
    const gradient = ctx.createLinearGradient(0, top, 0, floor)
    gradient.addColorStop(0, ink + '61')
    gradient.addColorStop(1, ink + '0b')
    ctx.fillStyle = gradient
    ctx.fill(fill)
    ctx.lineJoin = 'round'
    ctx.lineWidth = 1.6
    ctx.strokeStyle = ink
    ctx.stroke(path)
    for (const t of times) line(x(t), floor + 6, x(t), floor + 18, ink + 'c9', 1.65)
    if (cursor !== undefined) {
      let lo = 0, hi = curve.length - 1
      while (hi - lo > 1) {
        const mid = (hi + lo) >> 1
        if (curve[mid].time <= cursor) lo = mid
        else hi = mid
      }
      const a = curve[lo], b = curve[hi]
      const value = a.value + (b.value - a.value) * (cursor - a.time) / (b.time - a.time || 1)
      const px = x(cursor), py = y(value)
      line(px, top, px, floor + 18, '#47516eaa')
      ctx.fillStyle = ink
      ctx.beginPath()
      ctx.arc(px, py, 4, 0, Math.PI * 2)
      ctx.fill()
      const bx = Math.max(left, Math.min(right - 78, px > right - 95 ? px - 85 : px + 7))
      ctx.fillStyle = '#21263fee'
      ctx.beginPath()
      ctx.roundRect(bx, top, 78, 23, 5)
      ctx.fill()
      ctx.fillStyle = 'white'
      ctx.fillText('λ ' + value.toFixed(2), bx + 39, top + 12)
    }
  })
  if (cursor !== undefined) {
    const bx = Math.max(44, Math.min(width - 44, x(cursor)))
    ctx.fillStyle = '#21263f'
    ctx.fillRect(bx - 42, height - 29, 84, 23)
    ctx.fillStyle = 'white'
    ctx.fillText('t ' + cursor.toFixed(2), bx, height - 17)
  }
}

export function Tracks({ tracks, T, tex, truncated }: {
  tracks: Series; T: number; tex: string; truncated?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const element = canvas.current!
    let cursor: number | undefined, frame = 0
    function redraw() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => paint(element, tracks, T, cursor))
    }
    function move(e: PointerEvent) {
      // Lifting a finger fires pointerleave even when the tap stayed on the plot.
      if (e.type === 'pointerleave' && e.pointerType === 'touch') return
      const box = element.getBoundingClientRect()
      const t = T * (e.clientX - box.left - left) / (box.width - left - margin)
      cursor = e.type === 'pointerleave' || t < 0 || t > T ? undefined : t
      redraw()
    }
    const observer = new ResizeObserver(redraw)
    observer.observe(element)
    window.addEventListener('resize', redraw)
    element.addEventListener('pointerdown', move)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerleave', move)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', redraw)
      element.removeEventListener('pointerdown', move)
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerleave', move)
    }
  }, [tracks, T])
  return <section className="card timeline">
    <div className="model-strip"><Suspense><Equation tex={tex}/></Suspense></div>
    {truncated && <p className="notice" role="alert">2,500-event limit reached. Showing only the simulated interval. Reduce excitation or the horizon.</p>}
    <div className="plot-header flex flex-wrap items-center justify-between">
      <h2 className="flex items-center gap-2"><Activity size={18} className="accent"/>Intensity &amp; event rasters</h2>
      <div className="legend">{tracks.map(({ times }, i) => <span key={i}>
        <b className="dot" style={{ color: colors[i] }}/>{names[i]} · {times.length}
      </span>)}</div>
    </div>
    <canvas className="plot tracks" style={{ height: 130 * tracks.length + 38 }} ref={canvas}
      aria-label="Simulated intensities and event times. Each node has its own rate scale and shares the time axis."/>
    <div className="track-caption">Time (t) · Move across the plot to compare rates</div>
  </section>
}
