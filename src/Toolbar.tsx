import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Download, Layers, RefreshCw, Share2, Shuffle } from 'lucide-react'
import { exportLab, shareLink, type Events } from './exportUtils'
import type { Shared } from './urlState'

interface Props {
  children: ReactNode
  presets: Record<string, unknown>
  preset: string
  load: (name: string) => void
  seed: string
  setSeed: (value: string) => void
  data: Shared
  events?: Events
}

export function Toolbar({ children, presets, preset, load, seed, setSeed, data, events }: Props) {
  const id = useId()
  const menu = useRef<HTMLDetailsElement>(null)
  const [message, setMessage] = useState('')
  const timer = useRef<number>(0)
  function notify(text: string) {
    setMessage(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 2400)
  }
  useEffect(() => {
    function outside(e: Event) {
      if (menu.current && !menu.current.contains(e.target as Node)) menu.current.open = false
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      clearTimeout(timer.current)
    }
  }, [])
  return (
    <div className="toolbar">
      <h1>{children}</h1>
      <div className="actions">
        <div className="select-box preset">
          <Layers size={16} />
          <select aria-label="Presets" value={preset}
            onChange={e => load(e.target.value)}>
            <option value="" disabled>Custom settings</option>
            {Object.keys(presets).map(name => <option key={name}>{name}</option>)}
          </select>
          <ChevronDown size={15} />
        </div>
        <div className="seed">
          <label htmlFor={id}>Seed</label>
          <input id={id} inputMode="numeric" value={seed}
            onBlur={() => setSeed(String(Number(seed)))}
            onChange={e => {
              const v = e.target.value
              if (/^\d{0,9}$/.test(v)) setSeed(v)
            }}/>
          <button className="icon" title="Random seed" aria-label="Random seed"
            onClick={() => setSeed(String(Math.floor(Math.random() * 1000000)))}><Shuffle size={15}/></button>
        </div>
        <button className="primary" onClick={() => setSeed(String((Number(seed)+1) % 1000000000))}>
          <RefreshCw size={16}/>Resimulate
        </button>
        <button className="quiet" onClick={() => shareLink(data).then(() => notify('Link copied'),
          () => notify('Copy the link from your address bar'))}><Share2 size={15}/>Share</button>
        <details className="exports" ref={menu} onKeyDown={e => {
          if (e.key === 'Escape') {
            menu.current!.open = false
            menu.current!.querySelector('summary')!.focus()
          }
        }}>
          <summary className="quiet"><Download size={16}/>Export<ChevronDown size={14}/></summary>
          <div>{([['png','PNG'], ['csv','Events CSV'], ['json','Config JSON']] as const).map(([format, label]) =>
            <button key={format} disabled={!events && format !== 'json'} onClick={() => {
              const element = menu.current!
              element.open = false
              exportLab(format, element.closest('main')!, data, events).catch(() => notify('Export failed. Please retry.'))
            }}>Export {label}</button>)}</div>
        </details>
        {message && <span className="feedback" role="status">{message}</span>}
      </div>
    </div>
  )
}
