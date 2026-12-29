import { useRef, useState } from 'react'
import { FileSpreadsheet, Upload, X } from 'lucide-react'
import { CSV_BYTES } from './engine/csvFit'
import { simulate1d } from './engine/simulate1d'
import { Diagnostics } from './Diagnostics'
import { useSimulation } from './useSimulation'

function sample(bursty: boolean) {
  const { events } = simulate1d({ T: 300, seed: 101, link: 'linear', mu: bursty ? 0.23 : 0.9,
    kernel: { kind: 'exponential', alpha: bursty ? 1.6 : 0, beta: 2 } })
  return ['timestamp', ...events.map(e => e.time.toFixed(6))].join('\n')
}

function Fit({ text }: { text: string }) {
  const { result, busy, error } = useSimulation('csvFit', text)
  if (error) return <p className="notice" role="alert">{error}</p>
  if (busy || !result) return <p role="status">Fitting both models…</p>
  const { count, T, truncated, ties, mu, n, rate, lrt, pValue } = result
  const detected = pValue < 0.05
  return <>
    {truncated && <p className="notice" role="alert">Only the earliest 5,000 events were fitted.</p>}
    {ties && <p className="notice">Repeated timestamps create zero waits. Interpret the diagnostics with care.</p>}
    <div className="fit-summary" role="status">
      <span className={'badge ' + (detected ? 'excited' : 'green')}>
        {detected ? `Self-excitation detected (n̂ = ${n.toFixed(3)})` : 'Consistent with Poisson'}
      </span>
      <span>{count.toLocaleString('en-US')} events · T = {+T.toPrecision(6)}</span>
    </div>
    <dl className="fit-stats">
      {[['Poisson λ̂',rate], ['Hawkes μ̂',mu], ['Branching n̂',n], ['LRT',lrt], ['p-value',pValue]].map(([label,v]) =>
        <div key={label}><dt>{label}</dt><dd>{v === 0 && label === 'p-value' ? '<1e−300' : +Number(v).toPrecision(4)}</dd></div>)}
    </dl>
    <Diagnostics fit={result} fitted/>
    <p className="note">The first event sets time zero. Rates use N/T and the fitted Hawkes baseline. The plot compares
      the {count - 1} successive waits. The KS band and χ²₅ likelihood-ratio reference are approximate for fitted models.</p>
  </>
}

export function CsvFitModal() {
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const serial = useRef(0)
  function update(value: string) {
    serial.current++
    setError('')
    setText(value)
  }
  async function read(input?: File) {
    if (!input) return
    update('')
    const id = serial.current
    if (!/\.(csv|txt)$/i.test(input.name) || input.size > CSV_BYTES) {
      setError('Choose a .csv or .txt file up to 2 MB.')
      return
    }
    try {
      const content = await input.text()
      if (serial.current === id) {
        if (content.trim()) update(content)
        else setError('The file is empty.')
      }
    } catch {
      if (serial.current === id) setError('Could not read this file.')
    }
  }
  return <>
    <button className="guide" onClick={() => { setOpen(true); dialog.current?.showModal() }}>
      <FileSpreadsheet size={17}/>Fit CSV
    </button>
    <dialog ref={dialog} className="csv-modal" aria-labelledby="fit-title"
      onClose={() => { setOpen(false); setDragging(false); update('') }}
      onDragOver={e => { e.preventDefault(); setDragging(true) }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false) }}
      onDrop={e => { e.preventDefault(); setDragging(false); read(e.dataTransfer.files[0]) }}>
      <button className="icon float-right" aria-label="Close CSV fit" onClick={() => dialog.current?.close()}><X size={18}/></button>
      <h2 id="fit-title">Fit your own CSV</h2>
      <p className="note">Everything runs offline in this browser. No uploads. Closing clears your data.</p>
      <div className="samples">
        <button className="quiet" onClick={() => update(sample(true))}>Sample Bursty Alerts</button>
        <button className="quiet" onClick={() => update(sample(false))}>Sample Poisson Arrivals</button>
        <button className="quiet" onClick={() => file.current?.click()}><Upload size={15}/>Choose file</button>
        <input type="file" ref={file} hidden accept=".csv,.txt" onChange={e => {
          read(e.target.files?.[0])
          e.target.value = ''
        }}/>
      </div>
      <textarea aria-label="Timestamps" className={dragging ? 'dragging' : ''} spellCheck={false}
        placeholder="Paste one numeric timestamp per line or drop a .csv or .txt file here. A header is optional."
        value={text} onChange={e => update(e.target.value)}/>
      {error ? <p className="notice" role="alert">{error}</p> : open && text.trim() ? <Fit text={text}/> :
        <p className="note">Use consistent time units. We sort the timestamps and fit up to 5,000 events automatically.</p>}
    </dialog>
  </>
}
