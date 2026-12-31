import { lazy, Suspense, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Activity, ChevronDown, GitFork, MapPin, Pause, Play, RotateCcw, SkipBack, SlidersHorizontal, Trash2 } from 'lucide-react'
import { Slider } from './Parameters'
import { Toolbar } from './Toolbar'
import { useSimulation } from './useSimulation'
import { drawStrip, heatScale, mapRenderer, markerColors } from './spatialPlot'
import type { Epicenter, SpatialConfig, SpatialEvent } from './engine/simulateSpatiotemporal'
import type { Outputs } from './simulation.worker'
import type { Shared, SpatialModel } from './urlState'

const Equation = lazy(() => import('./Equation'))

// Keep one resize subscription through playback, using the latest frame on resize.
function useCanvas(paint: (element: HTMLCanvasElement) => void) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const redraw = useEffectEvent(() => paint(canvas.current!))
  useLayoutEffect(() => {
    const observer = new ResizeObserver(redraw)
    observer.observe(canvas.current!)
    window.addEventListener('resize', redraw)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', redraw)
    }
  }, [])
  useLayoutEffect(() => { redraw() }, [paint])
  return canvas
}

const presets: Record<string, SpatialModel> = {
  'Aftershock Clustering (Fault Line)': { background: 'fault', sigma: 0.045, n: 0.72, beta: 1.4, mu0: 1.6, T: 60 },
  'Epidemic Wave Diffusion': { background: 'uniform', sigma: 0.13, n: 0.78, beta: 0.9, mu0: 1.2, T: 60 },
  'Urban Hotspot Cascade': { background: 'hotspots', sigma: 0.065, n: 0.65, beta: 1.6, mu0: 1.5, T: 60 },
  'Spatial Poisson Null (CSR)': { background: 'uniform', sigma: 0.045, n: 0, beta: 1.4, mu0: 1.6, T: 60 },
}

interface MapProps {
  c: SpatialConfig
  result: Outputs['spatial']
  time: number
  arrows: boolean
  toggle: () => void
  drop: (shock: Epicenter) => void
  clear: () => void
}

function SpatialMap({ c, result, time, arrows, toggle, drop, clear }: MapProps) {
  const render = useMemo(mapRenderer, [])
  const touch = useRef(false)
  const [hover, setHover] = useState<SpatialEvent>()
  const [pin, setPin] = useState<SpatialEvent>()
  const visible = result.events.filter(e => e.time <= time)
  const focus = [hover, pin].find(e => e && visible.includes(e))
  const scale = heatScale(c)
  const { n, beta, sigma, mu0 } = c
  const tex = String.raw`\lambda(t,x,y) = ${mu0}\,f_{\mathrm{${c.background}}}(x,y)
    +\sum_{t_i<t}\frac{${n}\cdot ${beta}\,e^{-${beta}(t-t_i)}}{2\pi \cdot ${sigma}^2}
    \exp\!\left[-\frac{(x-x_i)^2+(y-y_i)^2}{2\cdot ${sigma}^2}\right]`
  const map = useCanvas(element => render(element,c,result.events,time,arrows,focus))

  function hit(e: MouseEvent<HTMLCanvasElement>, tapped = false) {
    const box = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - box.left) / box.width, y = 1 - (e.clientY - box.top) / box.height
    let nearest: SpatialEvent | undefined, distance = (tapped ? 18 : 7) / box.width
    for (const event of visible) {
      const d = Math.hypot(event.x - x, event.y - y)
      if (d <= distance) { nearest = event; distance = d }
    }
    return { x, y, nearest }
  }
  return <>
    <div className="model-strip"><Suspense><Equation tex={tex}/></Suspense></div>
    {result.truncated && <p className="notice" role="alert">1,500-event limit reached. The sample is incomplete. Reduce excitation or the horizon.</p>}
    <div className="plot-header flex flex-wrap items-center justify-between">
      <h2 className="flex items-center gap-2"><MapPin className="accent" size={18}/>Spatial intensity</h2>
      <div className="metrics"><span>Events <b>{visible.length} / {result.events.length}</b></span></div>
      <div className="shock-tools">{c.manualShocks?.length ?
        <button onClick={clear}><Trash2 size={14}/>Clear shocks ({c.manualShocks.length})</button> :
        <span>Click the map to drop an epicenter</span>}</div>
    </div>
    <div className="map-body">
      <canvas ref={map} className="spatial-map" tabIndex={0}
        aria-label="Spatial intensity on the unit square. Click a marker to pin its family or empty space to add a shock."
        onPointerDown={e => { touch.current = e.pointerType === 'touch' }}
        onPointerMove={e => {
          if (e.pointerType === 'touch') return
          const { nearest } = hit(e)
          setHover(nearest)
          e.currentTarget.style.cursor = nearest && !e.shiftKey ? 'pointer' : 'crosshair'
        }}
        onPointerLeave={() => setHover(undefined)}
        onKeyDown={e => { if (e.key === 'Escape') { setPin(undefined); setHover(undefined) } }}
        onClick={e => {
          const { x, y, nearest } = hit(e, touch.current)
          setHover(undefined)
          if (nearest && !e.shiftKey) setPin(nearest === pin ? undefined : nearest)
          else { setPin(undefined); drop({ time, x, y }) }
        }}/>
      <div className="map-info">
        <div>
          <h3>Intensity λ</h3>
          <div className="heat-key"/>
          <div className="flex justify-between"><code>0</code><code>{+(scale/4).toFixed(2)}</code><code>{scale}+</code></div>
          <p className="note">Rate per unit area · √ scale</p>
        </div>
        <div>
          <h3>Event generations</h3>
          <div className="legend">{['Immigrant','First generation','Later generations','Manual shock'].map((label,i) =>
            <span key={label}><b className="dot" style={{ color: markerColors[i] }}/>{label}</span>)}</div>
          <button className="tree flex items-center gap-2" role="switch" aria-checked={arrows} onClick={toggle}>
            <GitFork size={15}/>Genealogy arrows<span className="toggle ml-auto"/>
          </button>
        </div>
        <div className="cascade">
          {focus ? <>
            <h3>Cluster #{focus.clusterId} · {visible.filter(e => e.clusterId === focus.clusterId).length} events</h3>
            <p>Event #{focus.id} · Gen {focus.generation}<br/>t = {focus.time.toFixed(2)} · ({focus.x.toFixed(2)}, {focus.y.toFixed(2)})</p>
            {pin === focus && <button className="accent" onClick={() => setPin(undefined)}>Unpin cascade</button>}
          </> : <>
            <h3>Trace a cascade</h3>
            <p>Hover over a marker to highlight its family. Click to pin it.</p>
          </>}
        </div>
      </div>
    </div>
  </>
}

function Strip({ result, time, T, seek }: {
  result: Outputs['spatial']; time: number; T: number; seek: (t: number) => void
}) {
  const canvas = useCanvas(element => drawStrip(element,result.curve,T,time))
  const value = result.curve[Math.round(time / T * (result.curve.length - 1))].value
  function scrub(e: MouseEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    seek(T * Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)))
  }
  return <div className="strip">
    <div className="flex items-center gap-2"><Activity className="accent" size={16}/>Marginal intensity Λ(t)
      <code className="accent">{value.toFixed(2)}</code>
      <span className="ml-auto">Before boundary losses</span></div>
    <canvas ref={canvas} aria-label="Temporal rate before boundary losses. Drag to scrub."
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e) }}/>
  </div>
}

export function LabSpatiotemporal({ initial }: { initial?: Shared<4> }) {
  const state = initial?.state
  const [preset, setPreset] = useState(Object.keys(presets)[state?.preset ?? 0])
  const [model, setModel] = useState(state?.model ?? presets[preset])
  const [seed, setSeed] = useState(String(initial?.seed ?? 101))
  const [shocks, setShocks] = useState(state?.manualShocks ?? [])
  const [time, setTime] = useState(state?.time ?? 24)
  const [speed, setSpeed] = useState(state?.speed ?? 1)
  const [playing, play] = useState(false)
  const [arrows, setArrows] = useState(state?.arrows ?? true)
  const config = useMemo(() => ({ ...model, seed: Number(seed), manualShocks: shocks }), [model,seed,shocks])
  const { result, snapshot, error, busy } = useSimulation('spatial', config)
  const { T } = model
  const change = (patch: Partial<SpatialModel>) => setModel({ ...model, ...patch })
  function seek(t: number) { play(false); setTime(t) }
  function load(name: string) {
    setPreset(name)
    setModel(presets[name])
    setShocks([])
    seek(24)
  }

  useEffect(() => {
    if (!playing) return
    let frame: number, last = performance.now()
    function tick(now: number) {
      const dt = Math.max(0, now - last) / 1000
      last = now
      setTime(t => Math.min(T,t + dt * speed))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [T,playing,speed])
  useEffect(() => { if (time >= T) play(false) }, [time,T])

  return <main className="container-wide labs spatial">
    <Toolbar presets={presets} preset={JSON.stringify(model) === JSON.stringify(presets[preset]) ? preset : ''}
      load={load} seed={seed} setSeed={setSeed} events={!busy && !error ? result?.events : undefined}
      data={{ lab: 4, seed: Number(seed), state: { model, manualShocks: shocks, preset: Object.keys(presets).indexOf(preset), time, speed, arrows } }}>
      Spatial Hawkes <span>&amp;</span> Aftershock Cascades
    </Toolbar>
    <div className="layout">
      <aside className="card parameters">
        <div className="flex items-center gap-2"><SlidersHorizontal size={18} className="accent"/><h2>Parameters</h2>
          <button className="icon ml-auto" aria-label="Reset parameters" onClick={() => load(preset)}><RotateCcw size={16}/></button>
        </div>
        <div className="controls">
          <label>Background density<span className="select-box">
            <select value={model.background} onChange={e => change({ background: e.target.value as SpatialModel['background'] })}>
              <option value="fault">Diagonal fault</option><option value="uniform">Uniform</option><option value="hotspots">Urban hotspots</option>
            </select><ChevronDown size={15}/>
          </span></label>
        </div>
        <div className="sliders">
          <Slider name="Background rate" symbol="μ₀" value={model.mu0} min={0} max={6} update={mu0 => change({ mu0 })}/>
          <Slider name="Branching ratio" symbol="n" value={model.n} min={0} max={2} step={0.01} update={n => change({ n })}/>
          <Slider name="Temporal decay" symbol="β" value={model.beta} min={0.1} max={4} update={beta => change({ beta })}/>
          <Slider name="Spatial bandwidth" symbol="σ" value={model.sigma} min={0.015} max={0.25} step={0.005} update={sigma => change({ sigma })}/>
          <Slider name="Time horizon" symbol="T" value={T} min={10} max={120} step={1} update={next => {
            change({ T: next })
            setTime(t => Math.min(t,next))
            setShocks(prev => prev.filter(s => s.time <= next))
          }}/>
        </div>
        <div className="stability">
          <div className="flex items-center justify-between">Unit square
            <span className={'badge ' + (model.n >= 1 ? 'orange' : 'green')}>{model.n >= 1 ? 'n ≥ 1' : 'Absorbing edges'}</span>
          </div>
          <p className="note">Events outside the square are discarded. Increase σ to spread offspring farther from their parents.</p>
        </div>
      </aside>
      <div className="panels" aria-busy={busy}>
        {error ? <p className="notice" role="alert">{error}</p> : !result || !snapshot ? <p>Simulating…</p> :
          <section className="card timeline">
            <SpatialMap result={result} c={snapshot} time={time} arrows={arrows} toggle={() => setArrows(!arrows)}
              clear={() => setShocks([])} drop={s => setShocks(prev => prev.length < 1500 ? [...prev,s] : prev)}/>
            <Strip result={result} time={time} T={T} seek={seek}/>
            <div className="playback">
              <button className="primary" onClick={() => {
                if (time >= T) setTime(0)
                play(!playing)
              }}>{playing ? <Pause size={15}/> : <Play size={15}/>}{playing ? 'Pause' : 'Play'}</button>
              <button className="icon" title="Reset to t = 0" aria-label="Reset playback" onClick={() => seek(0)}><SkipBack size={16}/></button>
              <output>t = {time.toFixed(2)}</output>
              <input aria-label="Playback time" type="range" min={0} max={T} step={0.01} value={time}
                onChange={e => seek(e.target.valueAsNumber)}/>
              <div className="segmented counts">{[0.5,1,2].map(v =>
                <button key={v} aria-pressed={speed === v} onClick={() => setSpeed(v)}>{v}×</button>)}</div>
            </div>
          </section>}
      </div>
    </div>
  </main>
}
