import { Activity, useMemo, useRef, useState } from 'react'
import { BookOpen, X } from 'lucide-react'
import { Parameters } from './Parameters'
import { Diagnostics } from './Diagnostics'
import { Timeline } from './Timeline'
import { presets, defaultPreset } from './presets'
import { useSimulation } from './useSimulation'
import type { Model } from './engine/kernels'
import { Toolbar } from './Toolbar'
import { LabMulti } from './LabMulti'
import { LabConfounder } from './LabConfounder'
import { LabSpatiotemporal } from './LabSpatiotemporal'
import { CsvFitModal } from './CsvFitModal'
import { decodeState, type Shared } from './urlState'

const labs = ['Univariate & Tree', 'Multivariate E–I', 'Hidden Confounder', '2D Spatiotemporal']

function Header({ lab, select }: { lab: number; select: (i: number) => void }) {
  const guide = useRef<HTMLDialogElement>(null)
  return <header>
    <div className="container-wide masthead">
      <div className="brand"><img width="35" height="35" src={import.meta.env.BASE_URL + 'mark.svg'} alt=""/>Point Process Playground</div>
      <nav aria-label="Labs">
        {labs.map((name, i) => <button key={name} onClick={() => select(i)}
          aria-current={i === lab ? 'page' : undefined} className={i === lab ? 'current' : ''}>
          <b>{i+1}</b>{name}
        </button>)}
      </nav>
      <div className="header-tools">
        <CsvFitModal/>
        <button className="guide" onClick={() => guide.current?.showModal()}><BookOpen size={17}/>Guide</button>
      </div>
    </div>
    <dialog ref={guide} aria-label="Lab guide">
      <button className="icon float-right" aria-label="Close guide" onClick={() => guide.current?.close()}><X size={18}/></button>
      {lab === 3 ? <>
        <h2>Trace a spatial cascade</h2>
        <p>Play or drag the timeline to follow events. The field shows the intensity just before the cursor time. Darker regions have higher rates per unit area.</p>
        <h3>Drop an epicenter</h3>
        <p>Click empty space to force a shock. Hover over a marker to trace its family, or click to pin it. Shift-click to add a shock on top of a marker.</p>
        <h3>Read the boundary</h3>
        <p>Children outside the square are lost. The strip shows the temporal rate before boundary losses. The branching ratio n gives the expected number of children in unlimited time and space.</p>
      </> : lab === 1 ? <>
        <h2>Read the network</h2>
        <p>Columns send and rows receive. Select a link or a matrix cell to adjust its signed integral. A coral bar marks inhibition. Each track has its own vertical scale and shares the time cursor.</p>
        <h3>Check stability and fit</h3>
        <p>ρ(|A|) below one guarantees stability for these links. Opposing effects can cancel in ρ(A). The KS drawer compares each node’s integrated waits against the unit exponential law after a uniform transform.</p>
      </> : lab === 2 ? <>
        <h2>Prediction and causality</h2>
        <p>A fast response in X can predict a delayed Y even when both come from Z. Reveal the shared driver to refit on the same events, then compare the X → Y weight and p-value. Try resimulating to see sampling variation.</p>
        <h3>What the estimator sees</h3>
        <p>Each edge combines three exponential and two Erlang pulses. The likelihood ratio compares the fit with all five weights for that edge set to zero. The wave experiment fits a free scale per node against the known sinusoidal shape when revealed.</p>
      </> : <>
      <h2>Exploring a Hawkes process</h2>
      <h3>Read the timeline</h3>
      <p>λ(t) gives the instantaneous event rate. Each event adds a kernel to the baseline μ. An exponential kernel jumps immediately, a power law decays slowly and an Erlang pulse peaks after 1/β.</p>
      <h3>Trace a family</h3>
      <p>Hover over an event dot to see its ancestors and descendants. Click to pin it, use the arrow keys to step through events and press Escape to clear. For a nonnegative linear model, n is the expected number of direct children over infinite time.</p>
      <h3>Intervene and replay</h3>
      <p>Click inside the intensity plot to force an event. This switches to thinning and redraws the sample, so earlier events may change. Clear shocks to restore the original seeded run. Resimulate advances the seed by one.</p>
      <h3>Check the fit</h3>
      <p>Under a correct model, integrated waiting times transform to uniform values. Points should follow the diagonal. The KS test compares the largest CDF gap with 1.36/√N. Forced events affect intensity but are excluded from N. The fitted Poisson comparison uses N/T, so its band is a reference.</p>
      </>}
    </dialog>
  </header>
}

function LabOne({ initial }: { initial?: Shared<1> }) {
  const [preset, setPreset] = useState(initial ? Object.keys(presets)[initial.state.preset] : defaultPreset)
  const [model, setModel] = useState(initial?.state.model ?? presets[preset])
  const [seed, setSeed] = useState(String(initial?.seed ?? 101))
  const [shocks, setShocks] = useState(initial?.state.manualShocks ?? [])
  const [arcs, setArcs] = useState(initial?.state.arcs ?? true)
  const config = useMemo(() => ({ ...model, seed: Number(seed), manualShocks: shocks }), [model, seed, shocks])
  const { result, error, busy } = useSimulation('univariate', config)

  function load(name: string) {
    setModel(presets[name])
    setPreset(name)
    setShocks([])
  }

  function change(next: Model) {
    setModel(next)
    if (next.T < model.T) setShocks(shocks.filter(t => t <= next.T))
  }

  return <main className="container-wide">
      <Toolbar presets={presets} preset={JSON.stringify(model) === JSON.stringify(presets[preset]) ? preset : ''}
        load={load} seed={seed} setSeed={setSeed} events={!busy && !error ? result?.events : undefined}
        data={{ lab: 1, seed: Number(seed), state: { model, arcs, manualShocks: shocks, preset: Object.keys(presets).indexOf(preset) } }}>
        Univariate Hawkes <span>&amp;</span> Branching Genealogy
      </Toolbar>
      <div className="layout">
        <Parameters model={model} change={change} reset={() => load(preset)}/>
        <div className="panels" aria-busy={busy}>
          {error ? <p role="alert" className="notice">The simulation worker failed. Reload to retry.</p> :
            result ? <>
              <Timeline result={result} arcs={arcs} setArcs={setArcs} clear={() => setShocks([])}
                inject={t => setShocks(prev => prev.length < 2000 && t <= model.T ? [...prev, t] : prev)}/>
              <Diagnostics fit={result.fit}/>
            </> : <p role="status">Simulating…</p>}
        </div>
      </div>
    </main>
}

export default function App() {
  const [initial] = useState(() => decodeState(window.location.hash))
  const [lab, select] = useState((initial?.lab ?? 1) - 1)
  return <>
    <Header lab={lab} select={select}/>
    <Activity mode={lab === 0 ? 'visible' : 'hidden'}><LabOne initial={initial?.lab === 1 ? initial : undefined}/></Activity>
    <Activity mode={lab === 1 ? 'visible' : 'hidden'}><LabMulti initial={initial?.lab === 2 ? initial : undefined}/></Activity>
    <Activity mode={lab === 2 ? 'visible' : 'hidden'}><LabConfounder initial={initial?.lab === 3 ? initial : undefined}/></Activity>
    <Activity mode={lab === 3 ? 'visible' : 'hidden'}><LabSpatiotemporal initial={initial?.lab === 4 ? initial : undefined}/></Activity>
  </>
}
