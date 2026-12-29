import { useLayoutEffect, useRef, useState } from 'react'
import type { Inputs, Outputs, Reply } from './simulation.worker'
import SimulationWorker from './simulation.worker?worker&inline'

/** Termination interrupts synchronous EM, even midway through a row fit.
 * Keep an idle worker warm and ignore already queued replies by request ID. */
export function useSimulation<K extends keyof Inputs>(kind: K, config: Inputs[K]) {
  const [completed, setCompleted] = useState<{ config: Inputs[K]; result: Outputs[K] }>()
  const [error, setError] = useState('')
  const worker = useRef<Worker | null>(null)
  const serial = useRef(0)
  useLayoutEffect(() => () => {
    worker.current?.terminate()
    worker.current = null
  }, [])
  useLayoutEffect(() => {
    setError('')
    if (completed?.config === config) return
    const id = ++serial.current
    let running = false
    const timer = window.setTimeout(() => {
      running = true
      // Bundle the worker with the app so opening Fit CSV after disconnecting needs no fetch.
      const w = worker.current ??= new SimulationWorker()
      w.onmessage = ({ data }: MessageEvent<Reply<K>>) => {
        if (data.id !== serial.current || data.kind !== kind) return
        running = false
        if ('error' in data) setError(data.error)
        else setCompleted({ config, result: data.result })
      }
      w.onerror = () => {
        if (id === serial.current) setError('The simulation worker failed. Reload to retry.')
      }
      w.postMessage({ id, kind, config })
    }, kind === 'confounder' ? 75 : 16)
    return () => {
      serial.current++
      clearTimeout(timer)
      if (running) {
        worker.current?.terminate()
        worker.current = null
      }
    }
  }, [kind, config, completed])
  return { result: completed?.result, snapshot: completed?.config, error, busy: completed?.config !== config && !error }
}
