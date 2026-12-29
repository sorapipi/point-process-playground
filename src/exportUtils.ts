import type { Point } from './engine/simulate1d'
import type { SpatialEvent } from './engine/simulateSpatiotemporal'
import type { Arrival } from './engine/simulateMulti'
import { names } from './Network'
import { encodeState, type Shared } from './urlState'

export type Events = readonly (Point | SpatialEvent | Arrival)[]

export function eventsCsv(lab: Shared['lab'], events: Events) {
  const header = lab === 1 ? 'id,time,parent_id,cluster_id,generation,shock' :
    lab === 4 ? 'id,time,x,y,parent_id,cluster_id,generation,shock' : 'id,time,node,node_label'
  const rows = events.map((e,i) => {
    if ('node' in e) return [i, e.time, e.node, names[e.node]].join(',')
    const position = 'x' in e ? [e.x, e.y] : []
    return [e.id, e.time, ...position, e.parentId, e.clusterId, e.generation, e.shock].join(',')
  })
  return [header, ...rows, ''].join('\r\n')
}

export async function shareLink(data: Shared) {
  window.history.replaceState(window.history.state, '', encodeState(data))
  await navigator.clipboard.writeText(window.location.href)
}

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

function footer(data: Shared) {
  const { model } = data.state
  const words = [`Seed ${data.seed}`]
  for (const [key,v] of Object.entries(model)) {
    if (key === 'kernel') words.push(v.kind, ...Object.keys(v).slice(1).map(k => `${k}=${v[k]}`))
    else words.push(`${key}=${Array.isArray(v) ? JSON.stringify(v) : v}`)
  }
  if (data.lab === 1 || data.lab === 4) words.push(`Shocks ${data.state.manualShocks.length}`)
  if (data.lab === 3) words.push(data.state.reveal ? 'Driver revealed' : 'Driver hidden')
  if (data.lab === 4) words.push(`t=${data.state.time.toFixed(2)}`)
  return words
}

async function png(main: HTMLElement, data: Shared) {
  const plots = Array.from(main.querySelectorAll('canvas'))
  if (!plots.length) throw new Error('No plots')
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const width = Math.max(800, ...plots.map(p => p.clientWidth))
  const height = plots.reduce((sum,p) => sum + p.clientHeight + 16, 0)
  const lines: string[] = []
  ctx.font = '14px monospace'
  let line = ''
  for (const item of footer(data)) {
    const next = line ? line + '  ·  ' + item : item
    if (ctx.measureText(next).width > width) {
      lines.push(line)
      line = item
    } else line = next
  }
  lines.push(line)
  canvas.width = (width + 64) * 2
  canvas.height = (height + 115 + lines.length * 22) * 2
  ctx.fillStyle = 'white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.scale(2,2)
  ctx.fillStyle = '#181d31'
  ctx.font = 'bold 23px sans-serif'
  ctx.fillText(main.querySelector('h1')!.innerText.replace(/\s+/g,' '),32,43)
  let y = 74
  for (const plot of plots) {
    ctx.drawImage(plot, 32 + (width - plot.clientWidth) / 2, y, plot.clientWidth, plot.clientHeight)
    y += plot.clientHeight + 16
  }
  ctx.font = '14px monospace'
  ctx.fillStyle = '#505a70'
  lines.forEach((text,i) => ctx.fillText(text,32,y + 20 + i * 22,width))
  return new Promise<Blob>((resolve,reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG unavailable')), 'image/png'))
}

export async function exportLab(format: 'png' | 'csv' | 'json', main: HTMLElement, data: Shared, events?: Events) {
  const name = `point-process-lab${data.lab}-seed${data.seed}.${format}`
  if (format === 'json') download(new Blob([JSON.stringify(data,null,2)], { type: 'application/json' }), name)
  else if (format === 'csv' && events) download(new Blob([eventsCsv(data.lab,events)], { type: 'text/csv' }), name)
  else if (format === 'png') download(await png(main,data),name)
}
