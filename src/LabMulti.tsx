import { useMemo, useState } from 'react'
import { ChartScatter, Network as NetworkIcon, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { Network, names, type Pair } from './Network'
import { Slider } from './Parameters'
import { Toolbar } from './Toolbar'
import { Tracks } from './Tracks'
import { useSimulation } from './useSimulation'
import type { MultiModel as Model, Shared } from './urlState'
import type { Outputs } from './simulation.worker'

const initial: Model = { mu: [0.55, 0.25], A: [[0.5,-0.85],[0.75,0.15]], T: 60, link: 'linear', beta: 2 }
const presets: Record<string, Model> = {
  'Echo Chamber (Mutual Excitation)': { ...initial, A: [[0.2,0.55],[0.55,0.2]] },
  'E–I Oscillator (Predator–Prey)': initial,
  '3-Node Chain Cascade': { ...initial, mu: [0.6,0.1,0.1], A: [[0.15,0,0],[0.85,0.1,0],[0,0.9,0.15]] },
  'Inhibitory Winner-Take-All': { ...initial, mu: [0.75,0.75], A: [[0.65,-1.1],[-1.1,0.65]] },
  'Near-Critical 3-Node Network': { ...initial, mu: [0.15,0.15,0.15], A: [[0.3,0,0.67],[0.67,0.3,0],[0,0.67,0.3]] },
}

function Cell({ value, label, active, select, update }: {
  value: number; label: string; active: boolean; select: () => void; update: (v: number) => void
}) {
  const [draft, setDraft] = useState<string>()
  return <input inputMode="decimal" aria-label={label} title={label + ' (−2 to 2)'}
    className={(value > 0 ? 'excite' : value < 0 ? 'inhibit' : '') + (active ? ' chosen' : '')}
    value={draft ?? value.toFixed(2)} onFocus={e => { select(); e.target.select() }}
    onBlur={() => setDraft(undefined)} onKeyDown={e => {
      if (e.key === 'Enter') e.currentTarget.blur()
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        setDraft(undefined)
        update(Math.max(-2, Math.min(2, +(value + (e.key === 'ArrowUp' ? 0.05 : -0.05)).toFixed(2))))
      }
    }}
    onChange={e => {
      const text = e.target.value.replace('−','-')
      if (!/^[+-]?\d?\.?\d{0,2}$/.test(text) || Math.abs(Number(text)) > 2) return
      setDraft(text)
      if (Number.isFinite(Number(text))) update(Number(text))
    }}/>
}

function Spectrum({ rhoA, rhoAbsA }: Outputs['multivariate']) {
  const stable = +rhoAbsA.toPrecision(12) < 1
  return <div className="stability">
    <div className="flex items-center justify-between">Spectral radius
      <span className={'badge ' + (stable ? 'green' : 'orange')}>{stable ? 'Stable' : 'Uncertified'}</span>
    </div>
    <div className="radii">ρ(A) {rhoA.toFixed(3)} <span>ρ(|A|) {rhoAbsA.toFixed(3)}</span></div>
    <div className="scale">
      {[rhoA, rhoAbsA].map((v,i) => <span key={i} style={{ left: Math.min(1, v / 1.5) * 100 + '%',
        background: i ? '#5348e5' : '#252d48' }}/>)}
    </div>
    <div className="scale-labels"><span>0</span><span>1</span><span>1.5+</span></div>
    <p className="note">ρ(|A|) &lt; 1 guarantees stability. Above this bound, inhibition may still stabilize the network.</p>
  </div>
}

function Summary({ tracks, truncated }: Outputs['multivariate']) {
  return <details className="card ks">
    <summary><ChartScatter className="accent" size={19}/>Time-rescaling diagnostics <span className="drawer-sub">KS by node</span></summary>
    {truncated ? <p className="empty">Diagnostics require a complete sample.</p> :
      <div className="ks-table">
        <div className="test-row test-head"><span>Node</span><span>KS D</span><span>1.36/√N</span><span>95% test</span></div>
        {tracks.map(({ fit, times }, i) => <div className="test-row" key={i}>
          <span>{names[i]} · {times.length}</span><code>{fit?.d?.toFixed(3) ?? '—'}</code>
          <code>{fit?.band?.toFixed(3) ?? '—'}</code>
          {fit?.pass == null ? <span>—</span> : <span className={'badge ' + (fit.pass ? 'green' : 'red')}>{fit.pass ? 'Pass' : 'Fail'}</span>}
        </div>)}
      </div>}
  </details>
}

export function LabMulti({ initial: shared }: { initial?: Shared<2> }) {
  const [preset, setPreset] = useState(Object.keys(presets)[shared?.state.preset ?? 1])
  const [model, setModel] = useState(shared?.state.model ?? initial)
  const [seed, setSeed] = useState(String(shared?.seed ?? 101))
  const [[target, source], select] = useState<Pair>(shared?.state.selected ?? [1,0])
  const config = useMemo(() => ({ ...model, seed: Number(seed) }), [model, seed])
  const { result, error, busy } = useSimulation('multivariate', config)
  const { mu, A, beta, link, T } = model
  const change = (patch: Partial<Model>) => setModel({ ...model, ...patch })
  function load(name: string) {
    setModel(presets[name])
    setPreset(name)
    select([1,0])
  }
  function resize(size: number) {
    const next = Array.from({ length: size }, (_, i) => mu[i] ?? 0.3)
    change({ mu: next, A: next.map((_, i) => next.map((_, j) => A[i]?.[j] ?? (j === i - 1 ? 0.5 : 0))) })
    if (Math.max(target, source) >= size) select([1,0])
  }
  function edit(i: number, j: number, value: number) {
    change({ A: A.map((row, r) => r === i ? row.map((v, c) => c === j ? value : v) : row) })
  }
  const edge = A[target][source]
  return <main className="container-wide labs">
    <Toolbar presets={presets} preset={JSON.stringify(model) === JSON.stringify(presets[preset]) ? preset : ''}
      load={load} seed={seed} setSeed={setSeed} events={!busy && !error ? result?.events : undefined}
      data={{ lab: 2, seed: Number(seed), state: { model, selected: [target,source], preset: Object.keys(presets).indexOf(preset) } }}>
      Multivariate Network <span>&amp;</span> Excitation–Inhibition
    </Toolbar>
    <div className="layout">
      <aside className="card parameters">
        <div className="flex items-center gap-2"><SlidersHorizontal className="accent" size={18}/><h2>Parameters</h2>
          <button className="icon ml-auto" aria-label="Reset parameters" onClick={() => load(preset)}><RotateCcw size={16}/></button>
        </div>
        <div className="controls">
          <div>Nodes (K)<div className="segmented counts">{[2,3,4].map(k =>
            <button key={k} aria-pressed={mu.length === k} onClick={() => resize(k)}>{k}</button>)}</div>
          </div>
          <div>Link function<div className="segmented">{(['linear','softplus'] as const).map(v =>
            <button key={v} aria-pressed={link === v} onClick={() => change({ link: v })}>{v === 'linear' ? 'Linear / Clipped' : 'Softplus'}</button>)}</div>
          </div>
        </div>
        <div className="matrix">
          Signed influence matrix A
          <p>Source j (column) → Target i (row)</p>
          <table><thead><tr><th>i ↓</th>{mu.map((_, j) => <th key={j}>{names[j]}</th>)}</tr></thead>
            <tbody>{A.map((row, i) => <tr key={i}><th>{names[i]}</th>
              {row.map((v, j) => <td key={j}><Cell label={names[j] + ' → ' + names[i]} value={v}
                active={target === i && source === j} select={() => select([i,j])} update={w => edit(i,j,w)}/></td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {result && <Spectrum {...result}/>}
        <div className="sliders">
          {mu.map((v,i) => <Slider key={i} name={'Baseline ' + names[i]} symbol="μ" min={0} max={2} value={v}
            update={x => change({ mu: mu.map((m,j) => i === j ? x : m) })}/>)}
          <Slider name="Decay rate" symbol="β" min={0.1} max={6} value={beta} update={beta => change({ beta })}/>
          <Slider name="Time horizon" symbol="T" min={10} max={250} step={1} value={T} update={T => change({ T })}/>
        </div>
      </aside>
      <div className="panels" aria-busy={busy}>
        <section className="card network-panel">
          <div><h2><NetworkIcon className="accent" size={18}/>Directed network</h2>
            <Network A={A} selected={[target,source]} focus={select} description="Select an edge to adjust its weight"/>
          </div>
          <div className="inspector">
            <div className="legend"><span className="purple">⟶ Excitation</span><span className="negative">╌⊣ Inhibition</span></div>
            <Slider name={names[source] + ' → ' + names[target]} symbol="a" value={edge} min={-2} max={2} step={0.01}
              update={v => edit(target,source,v)}/>
            <p className="note">Select an edge or matrix entry. Its signed weight gives the kernel integral. A zero removes the link.</p>
          </div>
        </section>
        {error ? <p className="notice" role="alert">{error}</p> : result ? <>
          <Tracks tracks={result.tracks} T={result.end} truncated={result.truncated}
            tex={String.raw`\lambda_i(t)=\phi\!\left(\mu_i+\sum_j\sum_{t_m^{(j)}<t}a_{ij}\beta_{ij}e^{-\beta_{ij}(t-t_m^{(j)})}\right)`}/>
          <Summary {...result}/>
        </> : <p role="status">Simulating…</p>}
      </div>
    </div>
  </main>
}
