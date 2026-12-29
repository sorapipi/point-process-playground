import { ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { branchingRatio, type Kernel, type Model } from './engine/kernels'
import { kernels } from './presets'

type SliderProps = {
  name: string
  symbol: string
  value: number
  min: number
  max: number
  step?: number
  update: (v: number) => void
}

export function Slider({ name, symbol, value, min, max, step = 0.05, update }: SliderProps) {
  const fill = (value - min) / (max - min) * 100
  return <label className="slider">
    <span className="flex items-center">
      <i>{symbol}</i>{name}
      <span className="readout ml-auto">{value.toFixed(step === 1 ? 0 : step < 0.01 ? 3 : 2)}</span>
    </span>
    <input type="range" aria-label={name} value={value} min={min} max={max} step={step}
      onChange={e => update(e.target.valueAsNumber)}
      style={{ background: `linear-gradient(to right,var(--accent) ${fill}%,#e5e7ef ${fill}%)` }} />
  </label>
}

function Stability({ model }: { model: Model }) {
  // Keep decimal slider detents such as 0.3 * 3 on the intended boundary.
  const n = Number(branchingRatio(model.kernel).toPrecision(12))
  const nonlinear = model.link === 'softplus'
  const status = n < 0 ? 'Inhibitory' : n >= 1 ? 'Supercritical' : n >= 0.9 ? 'Near-critical' : 'Stable'
  const color = n >= 1 ? 'red' : n >= 0.9 ? 'orange' : 'green'
  return <div className="stability">
    <div className="flex justify-between items-center">
      <span>{nonlinear || n < 0 ? 'Kernel integral' : 'Branching ratio'}</span>
      <span className={'badge ' + color}><span className="dot" />{status}</span>
    </div>
    <div className="ratio"><i>n</i> = {n.toFixed(2)}</div>
    {n >= 0 && <>
      <div className="scale"><span style={{ left: Math.min(n / 1.5, 1) * 100 + '%' }}/></div>
      <div className="scale-labels"><span>0</span><span>1</span><span>1.5+</span></div>
    </>}
    {(nonlinear || n < 0) && <p className="note">No branching interpretation. {nonlinear && 'Stability labels refer to the linear kernel.'}</p>}
  </div>
}

interface Props {
  model: Model
  change: (model: Model) => void
  reset: () => void
}

export function Parameters({ model, change, reset }: Props) {
  const k = model.kernel
  const setKernel = (kernel: Kernel) => change({ ...model, kernel })
  return <aside className="card parameters">
    <div className="flex items-center gap-2">
      <SlidersHorizontal size={18} className="accent" />
      <h2>Parameters</h2>
      <button title="Reset parameters and clear shocks" aria-label="Reset parameters" className="icon ml-auto" onClick={reset}><RotateCcw size={16}/></button>
    </div>
    <div className="controls">
      <label>Kernel
        <span className="select-box">
          <select value={k.kind} onChange={e => setKernel(kernels[e.target.value as Kernel['kind']])}>
            <option value="exponential">Exponential</option>
            <option value="power">Power-law (Omori)</option>
            <option value="erlang">Delayed (Erlang-2)</option>
          </select>
          <ChevronDown size={16}/>
        </span>
      </label>
      <div>Link function
        <div className="segmented">
          {(['linear','softplus'] as const).map(link => <button key={link}
            aria-pressed={model.link === link} onClick={() => change({ ...model, link })}>
            {link === 'linear' ? 'Linear / Clipped' : 'Softplus'}
          </button>)}
        </div>
      </div>
    </div>
    <div className="sliders">
      <Slider name="Baseline rate" symbol="μ" min={0} max={2} value={model.mu} update={mu => change({ ...model, mu })}/>
      {k.kind === 'power' ? <>
        <Slider name="Amplitude" symbol="c" min={0} max={2} value={k.c} update={c => setKernel({ ...k, c })}/>
        <Slider name="Time scale" symbol="τ₀" min={0.1} max={3} value={k.tau0} update={tau0 => setKernel({ ...k, tau0 })}/>
        <Slider name="Exponent" symbol="p" min={1.05} max={4} value={k.p} update={p => setKernel({ ...k, p })}/>
      </> : <>
        <Slider name={k.kind === 'erlang' ? 'Kernel mass' : 'Excitation strength'} symbol="α"
          min={k.kind === 'erlang' ? 0 : -2} max={2} value={k.alpha} update={alpha => setKernel({ ...k, alpha })}/>
        <Slider name="Decay rate" symbol="β" min={0.1} max={4} value={k.beta} update={beta => setKernel({ ...k, beta })}/>
      </>}
      <Slider name="Time horizon" symbol="T" min={10} max={200} step={1} value={model.T}
        update={T => change({ ...model, T })}/>
    </div>
    <Stability model={model} />
  </aside>
}
