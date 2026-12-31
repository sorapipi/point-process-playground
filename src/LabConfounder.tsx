import { useMemo, useState } from 'react'
import { ChevronDown, CircleHelp, Eye, EyeOff, RotateCcw, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { classic, type ConfounderConfig } from './engine/confounder'
import { Network, names } from './Network'
import { Slider } from './Parameters'
import { Toolbar } from './Toolbar'
import { Tracks } from './Tracks'
import { useSimulation } from './useSimulation'
import type { Outputs } from './simulation.worker'
import type { Shared } from './urlState'

const first = 'Classic Delayed Confounder (Spurious X → Y)'
const wave = 'Phase-Shifted Common Wave μ(t)'
const presets: Record<string, ConfounderConfig> = {
  [first]: classic,
  'More Data Makes It Worse (T = 400)': { ...classic, T: 400 },
  [wave]: { ...classic, mechanism: 'wave', mu: 1.4 },
  'True Direct Cause + Confounder': { ...classic, direct: 0.5 },
}

type Fit = Outputs['confounder']['observed']
type Props = { c: ConfounderConfig; result: Outputs['confounder'] }

function pText(p: number) {
  return p === 0 ? 'p < 1e-300' : 'p = ' + (p < 0.001 ? p.toExponential(2) : p.toFixed(3))
}

function Verdict({ c, result: { observed, full } }: Props) {
  const before = observed.edges[1][0]
  const edge = (full ?? observed).edges[1][0]
  const driver = c.mechanism === 'wave' ? 'Wave adjusted' : 'Z observed'
  const spurious = c.direct === 0 && edge.pValue < 0.05
  const headline = spurious ? 'Spurious edge detected' : full ? driver :
    c.direct > 0 ? 'Direct cause present' : 'No significant X → Y edge'
  return <div className={'verdict ' + (spurious ? 'warn' : '')} role="status">
    <strong>{spurious && <TriangleAlert size={17}/>}{headline}</strong>
    <span>X → Y {full ? <>changed from <b>{before.weight.toFixed(2)}</b> to </> : 'estimated at '}
      <b>{edge.weight.toFixed(2)}</b> ({pText(edge.pValue)}). The true direct weight is {c.direct.toFixed(2)}.</span>
  </div>
}

function LrtTable({ fit, spurious }: { fit: Fit; spurious: boolean[][] }) {
  return <details className="card ks">
    <summary>All estimated edges <span className="drawer-sub">Row-wise LRT</span></summary>
    <div className="ks-table lrt">
      <div className="test-row test-head"><span>Edge</span><span>Weight</span><span>LRT</span><span>p-value</span></div>
      {fit.edges.map((row, i) => row.map(({ weight, lrt, pValue }, j) =>
        <div className="test-row" key={i + '-' + j}>
          <span className={spurious[i][j] ? 'badge red' : ''}>
            {spurious[i][j] && <TriangleAlert size={12} aria-label="Spurious"/>}{names[j]} → {names[i]}
          </span>
          <code>{weight.toFixed(3)}</code><code>{lrt.toFixed(2)}</code>
          <code>{pValue < 0.001 ? pValue.toExponential(1) : pValue.toFixed(3)}</code>
        </div>))}
      <p className="note">Each test removes all {fit.df} bases of one edge and refits the target. The χ² reference is conservative under non-negativity constraints. No multiple-testing correction is applied.</p>
    </div>
  </details>
}

function Comparison({ c, result }: Props) {
  const fit = result.full ?? result.observed
  const event = c.mechanism === 'latent'
  const truth = [[0,0,event ? c.xz : c.amp],[c.direct,0,event ? c.yz : c.amp],[0,0,event ? c.selfZ : 0]]
  const xy = fit.edges[1][0]
  const spurious = fit.edges.map((row,i) => row.map(({ pValue },j) => !truth[i][j] && pValue < 0.05))
  const A = fit.edges.map((row,i) => row.map(({ weight, pValue },j) =>
    pValue < 0.05 || (i === 1 && j === 0 && weight >= 0.005) ? weight : 0))
  const tip = 'χ² with M = ' + fit.df + ' degrees of freedom is a conservative Wilks reference under non-negativity constraints.'
  const tex = event
    ? String.raw`\lambda_Y(t)=\mu_Y+ a_{YX}\sum_{x<t} 2e^{-2(t-x)}+a_{YZ}\sum_{z<t}\beta_Y^2(t-z)e^{-\beta_Y(t-z)}`
    : String.raw`\mu_i(t)=\mu_0\left[1+A\sin\big(\omega(t-\delta_i)\big)\right],\quad \delta_X=0,\ \delta_Y=${c.phaseLag}`
  return <>
    <div className="comparison">
      <section className="card graph">
        <h2>True causal graph</h2>
        <Network A={truth} labels={event ? names : ['X','Y','μ(t)']} hidden={!c.reveal} description="Generating pathways"/>
        <div className="graph-info"><span className="badge orange">{event ? 'Z' : 'Wave'} {c.reveal ? 'observed' : 'hidden'}</span>
          X → Y · {c.direct.toFixed(2)}</div>
      </section>
      <section className="card graph">
        <h2>Estimated Granger–Hawkes graph
          <button className="hint" title={tip} aria-label={tip}
            onFocus={e => e.currentTarget.querySelector('span')?.scrollIntoView({ block: 'nearest' })}
            onClick={e => e.currentTarget.focus()}>
            <CircleHelp size={15}/><span>{tip}</span>
          </button>
        </h2>
        <Network A={A} spurious={spurious} description="Estimated X to Y and significant fitted edges"/>
        <div className="graph-info">{spurious[1][0] && <span className="badge red"><TriangleAlert size={12}/>Spurious</span>}
          X → Y · {xy.weight.toFixed(2)} · {pText(xy.pValue)}</div>
      </section>
    </div>
    <p className="graph-key">Showing X → Y and other links with p &lt; 0.05. Red marks significant links absent from the generating model.</p>
    <Tracks tracks={result.tracks} T={c.T} tex={tex}/>
    <LrtTable fit={fit} spurious={spurious}/>
  </>
}

export function LabConfounder({ initial }: { initial?: Shared<3> }) {
  const [model, setModel] = useState(initial ? { ...classic, ...initial.state.model } : classic)
  const [reveal, setReveal] = useState(initial?.state.reveal ?? false)
  const [preset, setPreset] = useState(Object.keys(presets)[initial?.state.preset ?? 0])
  const [seed, setSeed] = useState(String(initial?.seed ?? classic.seed))
  const { seed: _seed, reveal: _reveal, ...settings } = model
  const config = useMemo(() => ({ ...model, seed: Number(seed), reveal }), [model, seed, reveal])
  const { result, snapshot, error, busy } = useSimulation('confounder', config)
  const change = (patch: Partial<ConfounderConfig>) => setModel({ ...model, ...patch })
  const event = model.mechanism === 'latent'
  function load(name: string) {
    setPreset(name)
    setReveal(false)
    setModel(presets[name])
  }
  return <main className="container-wide labs">
    <Toolbar presets={presets} preset={JSON.stringify(model) === JSON.stringify(presets[preset]) ? preset : ''}
      load={load} seed={seed} setSeed={setSeed} events={!busy && !error ? result?.events : undefined}
      data={{ lab: 3, seed: Number(seed), state: { model: settings, reveal, preset: Object.keys(presets).indexOf(preset) } }}>
      Hidden Confounder <span>&amp;</span> Spurious Granger Edges
    </Toolbar>
    <div className="reveal-row">
      {error ? <p role="alert" className="notice">{error}</p> : busy || !result || !snapshot ?
        <p role="status" className="verdict">Fitting Hawkes models…</p> : <Verdict c={snapshot} result={result}/>}
      <button className="primary reveal" aria-pressed={reveal} onClick={() => setReveal(!reveal)}>
        {reveal ? <EyeOff size={18}/> : <Eye size={18}/>}
        {event ? reveal ? 'Hide Latent Confounder Z' : 'Reveal Latent Confounder Z'
          : reveal ? 'Hide Common Wave' : 'Reveal & Adjust for Wave'}
      </button>
    </div>
    <div className="layout">
      <aside className="card parameters">
        <div className="flex items-center gap-2"><SlidersHorizontal className="accent" size={18}/><h2>Parameters</h2>
          <button className="icon ml-auto" aria-label="Reset parameters" onClick={() => load(preset)}><RotateCcw size={16}/></button>
        </div>
        <div className="controls">
          <label>Shared driver<span className="select-box">
            <select value={model.mechanism} onChange={e => load(e.target.value === 'latent' ? first : wave)}>
              <option value="latent">Latent events Z</option><option value="wave">Phase-shifted wave</option>
            </select><ChevronDown size={16}/>
          </span></label>
        </div>
        <div className="sliders">
          <Slider name="Time horizon" symbol="T" min={25} max={500} step={1} value={model.T} update={T => change({ T })}/>
          <Slider name="True direct X → Y" symbol="a" min={0} max={1} value={model.direct} update={direct => change({ direct })}/>
          {event ? <>
            <Slider name="Fast Z → X" symbol="a" min={0} max={1.5} value={model.xz} update={xz => change({ xz })}/>
            <Slider name="Delayed Z → Y" symbol="a" min={0} max={1.5} value={model.yz} update={yz => change({ yz })}/>
            <Slider name="Y peak lag (1/β)" symbol="τ" min={0.1} max={3} value={model.lag} update={lag => change({ lag })}/>
            <Slider name="Baseline Z" symbol="μ" min={0} max={1.5} value={model.muZ} update={muZ => change({ muZ })}/>
            <Slider name="Self-excitation Z" symbol="a" min={0} max={0.7} value={model.selfZ} update={selfZ => change({ selfZ })}/>
          </> : <>
            <Slider name="Amplitude" symbol="A" min={0} max={1} value={model.amp} update={amp => change({ amp })}/>
            <Slider name="Phase lag" symbol="δ" min={0} max={6} step={0.1} value={model.phaseLag} update={phaseLag => change({ phaseLag })}/>
            <Slider name="Period" symbol="P" min={4} max={40} step={1} value={model.period} update={period => change({ period })}/>
            <Slider name="Mean baseline" symbol="μ" min={0.1} max={3} value={model.mu} update={mu => change({ mu })}/>
          </>}
        </div>
        <p className="note">{event ? 'Z drives X quickly and Y with a delay. Reveal Z to refit the same events with all three nodes.'
          : 'Reveal the wave to fit its known shape with a separate baseline scale for each node.'} The tracks show the generating intensities.</p>
      </aside>
      <div className="panels" aria-busy={busy}>
        {!error && result && snapshot && <Comparison c={snapshot} result={result}/>}
      </div>
    </div>
  </main>
}
