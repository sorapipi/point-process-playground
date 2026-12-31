import { Activity, GitFork, Trash2, Zap } from 'lucide-react'
import { lazy, Suspense, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { draw, geometry } from './plot'
import type { Result } from './simulation.worker'
import type { Point } from './engine/simulate1d'

const Equation = lazy(() => import('./Equation'))

interface Props {
  arcs: boolean
  setArcs: (value: boolean) => void
  result: Result
  inject: (time: number) => void
  clear: () => void
}

export function Timeline({ result, inject, clear, arcs, setArcs }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const touch = useRef(false)
  const [hover, setHover] = useState<Point>()
  const [pinned, setPinned] = useState<Point>()
  const { events, config, hasTree, truncated } = result
  const selected = [hover, pinned].find(e => e && events.includes(e))
  const tree = arcs && hasTree
  const inhibited = config.link === 'linear' && config.kernel.kind === 'exponential' && config.kernel.alpha < 0
  const count = events.filter(e => !e.shock).length

  useLayoutEffect(() => {
    const element = canvas.current!
    const render = () => draw(element, result, tree, selected)
    const observer = new ResizeObserver(render)
    observer.observe(element)
    window.addEventListener('resize', render)
    let active = true
    document.fonts.ready.then(() => { if (active) render() })
    render()
    return () => {
      active = false
      observer.disconnect()
      window.removeEventListener('resize', render)
    }
  }, [result, tree, selected])

  function hit(e: MouseEvent<HTMLCanvasElement>, tapped = false) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - box.left, py = e.clientY - box.top
    const { time, rug, x, zero } = geometry(box.width, box.height, config.T, tree)
    let event: Point | undefined, distance = tapped ? 18 : 7
    if (py >= rug - 21 && py <= rug + (tapped ? 18 : 10)) {
      for (const candidate of events) {
        const d = Math.abs(px - x(candidate.time))
        if (d < distance) { event = candidate; distance = d }
      }
    }
    const t = time(px)
    return { event, time: py <= zero && t >= 0 && t <= config.T ? t : undefined }
  }

  return <section className="card timeline">
    <div className="model-strip">
      <Suspense fallback={<div className="formula">λ(t)</div>}><Equation model={config}/></Suspense>
      <div className="metrics">
        <span>Events <b>{count}</b></span>
        <span>Mean rate <b>{truncated ? '—' : (count / config.T).toFixed(2)}</b></span>
      </div>
    </div>
    <div className="plot-header flex items-center flex-wrap">
      <h2 className="flex items-center gap-2"><Activity size={19} className="accent"/>Conditional intensity</h2>
      <div className="legend">
        <span><b className={'swatch ' + (inhibited ? 'coral' : '')}/>λ(t)</span>
        <span><b className="swatch dashed"/>Baseline μ</span>
      </div>
      <div className="shock-tools ml-auto">
        {config.manualShocks?.length ?
          <button onClick={clear}><Trash2 size={14}/>Clear shocks ({config.manualShocks.length})</button>
          : <span><Zap size={15}/>Click plot to add shock</span>}
      </div>
    </div>
    {truncated && <p className="notice" role="alert">2,000-event limit reached. This sample is incomplete. Reduce the horizon or excitation.</p>}
    <canvas ref={canvas} className={tree ? 'plot' : 'plot compact'} tabIndex={0}
      aria-label="Conditional intensity and event rug. Use arrow keys to inspect events or Escape to clear."
      onPointerDown={e => { touch.current = e.pointerType === 'touch' }}
      onPointerMove={e => {
        if (e.pointerType === 'touch') return
        const h = hit(e)
        setHover(h.event)
        e.currentTarget.style.cursor = h.event ? 'pointer' : h.time !== undefined ? 'crosshair' : 'default'
      }}
      onPointerLeave={() => setHover(undefined)}
      onKeyDown={e => {
        if (e.key === 'Escape') { setHover(undefined); setPinned(undefined) }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          const index = selected ? events.indexOf(selected) : -1
          setHover(undefined)
          setPinned(events[Math.min(events.length - 1, Math.max(0, index + (e.key === 'ArrowRight' ? 1 : -1)))])
        }
      }}
      onClick={e => {
        const h = hit(e, touch.current)
        setPinned(h.event === pinned ? undefined : h.event)
        setHover(undefined)
        if (h.time !== undefined && !h.event) inject(h.time)
      }} />
    <div className="plot-footer flex flex-wrap justify-between items-center">
      <div className="legend">
        <span><b className="dot purple"/>{hasTree ? 'Immigrant' : 'Event'}</span>
        {hasTree && <span><b className="dot teal"/>Offspring</span>}
        <span><b className="dot amber"/>Manual shock</span>
      </div>
      <button className="tree flex items-center gap-2" role="switch" disabled={!hasTree}
        aria-checked={tree} onClick={() => setArcs(!arcs)}>
        <GitFork size={15}/>{hasTree ? 'Genealogy arcs' : 'Genealogy requires a nonnegative linear model'}
        <span className="toggle"/>
      </button>
    </div>
  </section>
}
