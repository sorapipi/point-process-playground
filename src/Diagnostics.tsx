import { useState } from 'react'
import { ChartScatter, Check, ChevronDown, X } from 'lucide-react'
import type { Fit } from './engine/diagnostics'
import type { Result } from './simulation.worker'

function QQ({ model, baseline }: { model: Fit; baseline: Fit }) {
  const x = (u: number) => 45 + u * 345
  const y = (u: number) => 143 - u * 132
  const b = model.band ?? 0
  const ticks = [0, 0.25, 0.5, 0.75, 1]
  return <svg className="qq" viewBox="0 0 410 182" role="img" aria-label="Uniform Q-Q plot with 95 percent KS band">
    {ticks.map(t => <g key={t}>
      <path d={`M45 ${y(t)}H390 M${x(t)} 11V143`} stroke="#e5e8f1"/>
      <text x={x(t)} y={158} textAnchor="middle">{t}</text>
      <text x={38} y={y(t)+3.5} textAnchor="end">{t}</text>
    </g>)}
    <text x="217" y="177" textAnchor="middle">Theoretical quantile</text>
    <text transform="translate(10 77) rotate(-90)" textAnchor="middle">Observed PIT</text>
    <svg x="45" y="11" width="345" height="132" overflow="hidden">
      <path d={`M0 ${132*(1+b)}L345 ${132*b}v${-264*b}L0 ${132*(1-b)}Z`} fill="#e2e5fa" opacity=".75"/>
      <path d="M0 132L345 0" stroke="#868ba5" strokeDasharray="4 3"/>
    </svg>
    {[baseline, model].map((fit, i) => <g key={i} fill={i ? '#5548ec' : '#ee8730'} fillOpacity=".85">
      {fit.cdf.map(({ u, probability }, j) =>
        <circle key={j} cx={x(probability - 0.5 / fit.pit.length)} cy={y(u)} r="2.25" />)}
    </g>)}
  </svg>
}

function Row({ name, fit, color }: { name: string; fit: Fit; color: string }) {
  return <div className="test-row">
    <span className="flex items-center gap-2"><b className={'dot ' + color}/>{name}</span>
    <code>{fit.d?.toFixed(3)}</code>
    <span className={'badge ' + (fit.pass ? 'green' : 'red')}>
      {fit.pass ? <Check size={13}/> : <X size={13}/>}{fit.pass ? 'Pass' : 'Fail'}
    </span>
  </div>
}

export function Diagnostics({ fit, fitted = false }: { fit: Result['fit']; fitted?: boolean }) {
  const [open, setOpen] = useState(true)
  return <section className="card diagnostics">
    <button className="flex items-center gap-2 w-full" onClick={() => setOpen(!open)} aria-expanded={open}>
      <ChartScatter size={19} className="accent"/><span className="heading">Time-rescaling diagnostics</span>
      <span className="drawer-sub">Q–Q / KS</span>
      <ChevronDown size={18} className={'ml-auto ' + (open ? 'rotate-180' : '')} />
    </button>
    {open && (fit?.model.pit.length ? <div className="diagnostic-content">
      <div className="qq-wrap"><QQ {...fit}/></div>
      <div className="tests">
        <div className="test-row test-head"><span>Model</span><span>KS D</span><span>95% test</span></div>
        <Row fit={fit.model} name={fitted ? 'Fitted Hawkes' : 'True model'} color="purple"/>
        <Row fit={fit.baseline} name="Homogeneous Poisson" color="tangerine"/>
        <div className="band"><b/>95% KS band ±{fit.model.band?.toFixed(3)}<span> N = {fit.model.pit.length}</span></div>
      </div>
    </div> : <p className="empty">{fit ? 'Waiting for a stochastic event.' : 'Diagnostics are unavailable for a truncated sample.'}</p>)}
  </section>
}
