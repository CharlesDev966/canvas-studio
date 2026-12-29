import { useEffect, useState } from 'react'
import paper from 'paper'
import { useStore } from '../store'
import { useSlices, allSlices, addSlice } from './slices'

export default function Overlay() {
  const { tool, active } = useSlices()
  useStore((s) => s.shapes) // redraw when layers move
  const [, tick] = useState(0)
  const [drag, setDrag] = useState<{ a: paper.Point; b: paper.Point } | null>(null)
  useEffect(() => { // follow pan, zoom and moved layers
    let id = 0, last = ''
    const loop = () => {
      const now = `${paper.view?.zoom} ${paper.view?.center} `
      if (now !== last) { last = now; tick((n) => n + 1) }
      id = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(id)
  }, [])
  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    return paper.view.viewToProject(new paper.Point(e.clientX - r.left, e.clientY - r.top)).round()
  }
  const box = (x: number, y: number, w: number, h: number) => {
    const p = paper.view.projectToView(new paper.Point(x, y)), z = paper.view.zoom
    return { left: p.x, top: p.y, width: w * z, height: h * z }
  }
  if (!paper.view) return null
  const rect = drag && new paper.Rectangle(drag.a, drag.b)
  return (
    <div className={`absolute inset-0 overflow-hidden ${tool === 'slice' ? 'cursor-crosshair touch-none' : 'pointer-events-none'}`}
      onWheel={(e) => document.querySelector('canvas.touch-none')?.dispatchEvent(new WheelEvent('wheel', e.nativeEvent))}
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag({ a: at(e), b: at(e) }) }}
      onPointerMove={(e) => drag && setDrag({ a: drag.a, b: at(e) })}
      onPointerUp={() => { if (rect && rect.width > 2 && rect.height > 2) addSlice({ x: rect.x, y: rect.y, w: rect.width, h: rect.height }); setDrag(null) }}>
      {allSlices().slice(1).map((s) => (
        <div key={s.id} className="pointer-events-none absolute border border-dashed border-[#F59E0B]" style={{ ...box(s.x, s.y, s.w, s.h), borderWidth: s.id === active ? 2 : 1 }}>
          <span className="absolute left-0 top-0 whitespace-nowrap bg-[#F59E0B] px-1 text-[10px] text-black">{s.name}</span>
          <span className="absolute bottom-0 right-0 whitespace-nowrap bg-black/70 px-1 text-[10px] text-white">{Math.round(s.w)} × {Math.round(s.h)}</span>
        </div>
      ))}
      {rect && <div className="absolute border border-dashed border-[#F59E0B] bg-[#F59E0B]/10" style={box(rect.x, rect.y, rect.width, rect.height)} />}
    </div>
  )
}
