import { useEffect, useState } from 'react'
import paper from 'paper'
import { useStore, Shape } from '../store'
import { makeItem } from '../geometry'
import { textToPath, canOutline } from '../fontTools'

const cursor = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><text x="1" y="17" font-size="15" fill="white" stroke="black" stroke-width="3" paint-order="stroke">~T</text></svg>')}") 4 14, text`

// the first contour of a layer, in drawing coordinates
function curveOf(s: Shape) {
  const item = makeItem(s)
  const path = item instanceof paper.Path ? item : (item.getItem({ class: paper.Path }) as paper.Path | null)
  const copy = path?.clone({ insert: false }) ?? null
  item.remove()
  return copy
}
function hit(e: PointerEvent) {
  const r = paper.view.element.getBoundingClientRect()
  const p = paper.view.viewToProject(new paper.Point(e.clientX - r.left, e.clientY - r.top))
  for (const s of [...useStore.getState().shapes].reverse()) {
    if (s.hidden || s.locked || ['text', 'image', 'frame'].includes(s.type)) continue
    const path = curveOf(s), at = path?.getNearestLocation(p)
    if (path && at && at.point.getDistance(p) * paper.view.zoom < 8) return { path, at: at.offset / path.length }
  }
  return null
}

export default function TextPath() {
  const [, tick] = useState(0)
  const { shapes, selected, tool } = useStore()
  const s = shapes.find((i) => selected.includes(i.id) && i.onPath && !i.rotation)

  useEffect(() => { if (!s) return; let id = requestAnimationFrame(function loop() { tick((n) => n + 1); id = requestAnimationFrame(loop) }); return () => cancelAnimationFrame(id) }, [!!s])

  useEffect(() => {
    const on = (e: PointerEvent) => {
      const st = useStore.getState(), el = paper.view?.element
      if (st.tool !== 'text' || e.target !== el) return
      const found = hit(e)
      if (e.type === 'pointermove') { el.style.cursor = found ? cursor : ''; return }
      if (!found || e.button !== 0) return
      e.stopPropagation()
      const b = found.path.bounds.clone(), local = found.path.clone({ insert: false })
      local.translate(b.topLeft.multiply(-1))
      const text = window.prompt('Text along this path', 'Text on a path')
      if (!text) return
      const id = crypto.randomUUID()
      st.edit((all) => [...all, { id, type: 'text', name: 'Path text', text, x: b.x, y: b.y, width: b.width || 1, height: b.height || 1, rotation: 0, fill: '#8e8e93', stroke: null, strokeWidth: 0, size: 24,
        onPath: { d: local.pathData, w: b.width || 1, h: b.height || 1, start: found.path.closed ? found.at : 0, end: found.path.closed ? (found.at + 0.999) % 1 : 1 } }])
      st.select([id])
      st.setTool('select')
      el.style.cursor = ''
    }
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return
      const st = useStore.getState()
      const texts = st.shapes.filter((i) => st.selected.includes(i.id) && i.type === 'text' && canOutline(i.font))
      if (!texts.length) return
      e.preventDefault()
      texts.reduce((done, t) => done.then(() => textToPath(t)), Promise.resolve()).catch((err) => window.alert(err.message))
    }
    window.addEventListener('pointermove', on, true)
    window.addEventListener('pointerdown', on, true)
    window.addEventListener('keydown', keys)
    return () => { window.removeEventListener('pointermove', on, true); window.removeEventListener('pointerdown', on, true); window.removeEventListener('keydown', keys) }
  }, [])
  useEffect(() => { if (tool !== 'text' && paper.view) paper.view.element.style.cursor = '' }, [tool])

  if (!s || !paper.view) return null
  const o = s.onPath!, path = new paper.Path({ pathData: o.d, insert: false })
  path.scale(s.width / o.w, s.height / o.h, new paper.Point(0, 0))
  path.translate(new paper.Point(s.x, s.y))
  const set = (p: Partial<NonNullable<Shape['onPath']>>) => useStore.getState().edit((all) => all.map((i) => (i.id === s.id ? { ...i, onPath: { ...o, ...p } } : i)), 'textpath')
  return <svg className="pointer-events-none absolute inset-0 h-full w-full">
    {(['start', 'end'] as const).map((k) => {
      const v = paper.view.projectToView(path.getPointAt(Math.min(o[k], 0.9999) * path.length))
      return <path key={k} d="M0 0L-6 -12H6Z" transform={`translate(${v.x} ${v.y})`} fill={k === 'start' ? '#22c55e' : '#ef4444'} stroke="#fff" className="pointer-events-auto cursor-grab touch-none"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.buttons) return
          const r = paper.view.element.getBoundingClientRect()
          set({ [k]: path.getNearestLocation(paper.view.viewToProject(new paper.Point(e.clientX - r.left, e.clientY - r.top))).offset / path.length })
        }}><title>{k === 'start' ? 'Drag to slide the text. Use Flip side to move it inside or outside.' : 'Drag to set where the text ends.'}</title></path>
    })}
    <foreignObject x="8" y="8" width="90" height="28"><button className="btn pointer-events-auto" onClick={() => set({ flip: !o.flip })}>Flip side</button></foreignObject>
  </svg>
}
