import { Minus, Mouse, Plus } from 'lucide-react'
import { useStore } from '../store'
import { useView } from '../board'
import { useHud } from '../hud'
import { tools } from './ToolStrip'

export default function StatusBar() {
  const { x, y, zoom } = useHud()
  const tool = useStore((s) => s.tool)
  const wheel = useView((v) => v.wheel)
  const step = (factor: number) => window.dispatchEvent(new CustomEvent('canvas-zoom', { detail: factor }))
  const small = 'grid h-[22px] w-6 place-items-center hover:bg-hover'
  return (
    <footer className="z-10 flex h-6 shrink-0 items-center gap-3 border-t border-line bg-panel px-2 text-[11px] tabular-nums">
      <span className="hidden w-32 shrink-0 gap-3 sm:flex"><span>X {Math.round(x)}</span><span>Y {Math.round(y)}</span></span>
      <span className="min-w-0 flex-1 truncate text-muted">{tools.find((t) => t.id === tool)!.hint}</span>
      <button aria-label="Mouse wheel" aria-pressed={wheel === 'zoom'} className={`${small} ${wheel === 'zoom' ? 'text-accent' : ''}`}
        title={wheel === 'zoom' ? 'Mouse wheel zooms. Click to make it scroll.' : 'Mouse wheel scrolls. Click to make it zoom.'}
        onClick={() => useView.setState({ wheel: wheel === 'zoom' ? 'scroll' : 'zoom' })}><Mouse size={12} aria-hidden /></button>
      <span className="flex items-center">
        <button className={small} aria-label="Zoom out" title="Zoom out (-)" onClick={() => step(0.8)}><Minus size={12} aria-hidden /></button>
        <span className="w-10 text-center">{Math.round(zoom * 100)}%</span>
        <button className={small} aria-label="Zoom in" title="Zoom in (+)" onClick={() => step(1.25)}><Plus size={12} aria-hidden /></button>
      </span>
    </footer>
  )
}
