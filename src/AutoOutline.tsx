import { useState } from 'react'
import { applyOutline } from './outline'
import { toNodes } from './pen'
import { useStore } from './store'

// Shown in the node tool when there is a picture to trace
export default function AutoOutline() {
  const { tool, shapes, selected } = useStore()
  const [edge, setEdge] = useState(40)
  const [detail, setDetail] = useState(7)
  const [busy, setBusy] = useState(false)
  if (tool !== 'node' || selected.length !== 1) return null
  const one = shapes.find((s) => s.id === selected[0])
  if (!one) return null
  const path = one.type !== 'image' && toNodes(one) ? one : undefined
  // the selected picture, or the top picture under the selected path
  const image = one.type === 'image' ? one : path && [...shapes].reverse().find((s) => s.type === 'image' && !s.hidden &&
    path.x < s.x + s.width && path.x + path.width > s.x && path.y < s.y + s.height && path.y + path.height > s.y)
  if (!image) return null
  const run = async () => {
    setBusy(true)
    try { await applyOutline(image, path, edge, detail) } finally { setBusy(false) }
  }
  const slider = (name: string, value: number, min: number, max: number, set: (n: number) => void) => (
    <label className="min-w-0 flex-1 text-xs text-muted">{name}
      <input type="range" className="w-full" min={min} max={max} value={value} onChange={(e) => set(e.target.valueAsNumber)} />
    </label>
  )
  return (
    <div className="absolute inset-x-0 top-[calc(5.5rem+env(safe-area-inset-top))] z-10 mx-auto flex w-max max-w-[94vw] items-center gap-3 rounded-3xl border border-line bg-panel px-3 py-2 shadow-xl shadow-black/10">
      {slider('Edge', edge, 5, 150, setEdge)}
      {slider('Detail', detail, 1, 10, setDetail)}
      <button className="shrink-0 rounded-2xl bg-accent px-3 py-2 text-white disabled:opacity-50" disabled={busy} onClick={run}>{busy ? 'Tracing…' : 'Auto outline'}</button>
    </div>
  )
}
