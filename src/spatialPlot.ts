import { evaluateSpatialField, type SpatialConfig, type SpatialEvent } from './engine/simulateSpatiotemporal'
import type { Sample } from './engine/simulate1d'

const palette = [[250,250,255], [227,228,255], [175,177,250], [109,102,225], [60,33,136]]
const grid = 64
export const markerColors = ['#5146e5','#078e89','#c54276','#ec9207']

function surface(canvas: HTMLCanvasElement) {
  const { width, height } = canvas.getBoundingClientRect()
  const dpr = window.devicePixelRatio || 1
  const ctx = canvas.getContext('2d')!
  if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr)
  if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr)
  ctx.setTransform(dpr,0,0,dpr,0,0)
  ctx.clearRect(0,0,width,height)
  return { ctx, width, height }
}

export function heatScale({ mu0, n, beta, sigma }: SpatialConfig) {
  return Math.ceil(Math.max(1, mu0 * 10, 2 * n * beta / (2 * Math.PI * sigma ** 2)))
}

export function mapRenderer() {
  const buffer = document.createElement('canvas')
  buffer.width = buffer.height = grid
  const pixels = buffer.getContext('2d')!
  const image = pixels.createImageData(grid, grid)
  return (canvas: HTMLCanvasElement, c: SpatialConfig, events: SpatialEvent[], time: number,
          arrows: boolean, focus?: SpatialEvent) => {
    const { ctx, width: size } = surface(canvas)
    const field = evaluateSpatialField(c, events, time, grid)
    const scale = heatScale(c)
    for (let i = 0; i < field.length; i++) {
      const p = Math.min(4, 4 * Math.sqrt(field[i] / scale))
      const j = Math.min(3, Math.floor(p))
      for (let channel = 0; channel < 3; channel++) {
        image.data[4 * i + channel] = palette[j][channel] * (1 - p + j) + palette[j+1][channel] * (p - j)
      }
      image.data[4 * i + 3] = 255
    }
    pixels.putImageData(image,0,0)
    ctx.save()
    ctx.translate(0,size)
    ctx.scale(1,-1)
    ctx.drawImage(buffer,0,0,size,size)
    ctx.restore()
    ctx.fillStyle = '#47438d16'
    for (let k = 1; k < 5; k++) {
      ctx.fillRect(k * size / 5,0,1,size)
      ctx.fillRect(0,k * size / 5,size,1)
    }
    const inFamily = (e: SpatialEvent) => !focus || e.clusterId === focus.clusterId
    if (arrows) {
      const parents = new Map(events.map(e => [e.id, e]))
      for (const e of events) {
        if (e.time > time || e.parentId === null || !inFamily(e)) continue
        const parent = parents.get(e.parentId)!
        const dx = (e.x - parent.x) * size, dy = (parent.y - e.y) * size
        const d = Math.hypot(dx,dy)
        ctx.save()
        ctx.translate(parent.x * size, (1 - parent.y) * size)
        ctx.rotate(Math.atan2(dy,dx))
        ctx.strokeStyle = focus ? '#262248' : '#28244caa'
        ctx.lineWidth = focus ? 1.8 : 1.2
        ctx.beginPath()
        ctx.moveTo(0,0)
        ctx.lineTo(d,0)
        if (d > 10) {
          ctx.moveTo(d-8,-3)
          ctx.lineTo(d-4,0)
          ctx.lineTo(d-8,3)
        }
        ctx.stroke()
        ctx.restore()
      }
    }
    for (const e of events) {
      const age = time - e.time
      if (age < 0) break
      const x = e.x * size, y = (1 - e.y) * size
      const color = markerColors[e.shock ? 3 : Math.min(2,e.generation)]
      const alpha = inFamily(e) ? focus || age < 3 || e.shock ? 1 : 0.76 : 0.13
      if (age < 1.5) {
        ctx.globalAlpha = alpha * (1 - age / 1.5)
        ctx.beginPath()
        ctx.arc(x,y,6 + 16 * age,0,2 * Math.PI)
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.stroke()
      }
      ctx.globalAlpha = alpha
      ctx.fillStyle = color
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.arc(x,y,e.shock || e === focus ? 6 : 4,0,2 * Math.PI)
      ctx.fill()
      ctx.stroke()
      if (e === focus) {
        ctx.beginPath()
        ctx.arc(x,y,8,0,2 * Math.PI)
        ctx.strokeStyle = '#171b35'
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
  }
}

export function drawStrip(canvas: HTMLCanvasElement, curve: Sample[], T: number, time: number) {
  const { ctx, width, height } = surface(canvas)
  const peak = Math.max(1, ...curve.map(s => s.value))
  const floor = height - 21
  const x = (t: number) => t / T * width
  const y = (rate: number) => floor - rate / peak * (floor - 5)
  ctx.font = '11px "JetBrains Mono Variable", monospace'
  for (let i = 0; i <= 5; i++) {
    const t = T * i / 5
    ctx.fillStyle = '#e6e8f4'
    ctx.fillRect(x(t),0,1,floor)
    ctx.fillStyle = '#65718c'
    ctx.textAlign = i === 0 ? 'left' : i === 5 ? 'right' : 'center'
    ctx.fillText(String(t),x(t),height-4)
  }
  const path = new Path2D()
  for (const s of curve) path.lineTo(x(s.time),y(s.value))
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#5348e5'
  ctx.lineWidth = 1.6
  ctx.stroke(path)
  path.lineTo(width,floor)
  path.lineTo(0,floor)
  ctx.fillStyle = '#5348e51a'
  ctx.fill(path)
  ctx.fillStyle = '#cc7800'
  ctx.fillRect(Math.min(width-2, Math.max(0,x(time)-1)),0,2,floor)
  ctx.beginPath()
  ctx.arc(x(time),y(curve[Math.round(time / T * (curve.length - 1))].value),4,0,2 * Math.PI)
  ctx.fill()
}
