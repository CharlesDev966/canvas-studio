import { useEffect, useRef } from 'react'
import paper from 'paper'
import { useStore, Shape, Point } from './store'
import { facetShape } from './facet'
import { makeItem, boundsOf, isoMatrix } from './geometry'
import { applyFx, useFx } from './fx'
import { useBoard, sizes } from './board'

let count = 0
const names = { rectangle: 'Rectangle', ellipse: 'Ellipse', pen: 'Path', text: 'Text', facet: 'Low-poly', path: 'Path' }

function makeShape(type: Shape['type'], p: Point): Shape {
  const line = type === 'pen'
  return {
    id: crypto.randomUUID(), type, name: `${names[type]} ${++count}`,
    x: p.x, y: p.y, width: 0, height: 0, rotation: 0,
    fill: line ? null : type === 'text' ? '#8e8e93' : '#b9bbc2',
    stroke: line ? '#3e91ff' : null, strokeWidth: 2
  }
}

function hit(p: paper.Point, shapes: Shape[]) {
  return [...shapes].reverse().find((s) => {
    if (s.hidden) return false
    if (s.iso || s.extrude) return boundsOf(s).contains(p)
    const c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2)
    const q = p.rotate(-s.rotation, c)
    const pad = 4 / paper.view.zoom
    return Math.abs(q.x - c.x) <= s.width / 2 + pad && Math.abs(q.y - c.y) <= s.height / 2 + pad
  })
}

export default function Canvas() {
  const host = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLCanvasElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const print = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = host.current!, canvas = ref.current!
    paper.setup(canvas)
    const view = paper.view
    let space = false
    const GRID = 8
    type Box = paper.Rectangle
    let drag:
      | { mode: 'pan'; x: number; y: number }
      | { mode: 'move'; id: string; before: string; start: paper.Point; box: Box; moved: boolean }
      | { mode: 'marquee'; start: paper.Point; end: paper.Point; base: string[] }
      | { mode: 'draw'; id: string; before: string; start: paper.Point; trail: paper.Point[] }
      | null = null
    let guides: { axis: 'x' | 'y'; at: number }[] = []

    // Alignment with other shapes wins; otherwise the first line lands on the grid.
    const snapAxis = (axis: 'x' | 'y', lines: number[], others: Box[]) => {
      let best = 6 / view.zoom, delta: number | null = null, at = 0
      for (const b of others) {
        for (const t of axis === 'x' ? [b.left, b.center.x, b.right] : [b.top, b.center.y, b.bottom]) {
          for (const l of lines) if (Math.abs(t - l) < best) { best = Math.abs(t - l); delta = t - l; at = t }
        }
      }
      if (delta !== null) { guides.push({ axis, at }); return delta }
      return useStore.getState().snap ? Math.round(lines[0] / GRID) * GRID - lines[0] : 0
    }
    const others = (skip: string[]) =>
      useStore.getState().shapes.filter((s) => !s.hidden && !skip.includes(s.id)).map(boundsOf)
    const snapPoint = (p: paper.Point, skip: string[]) => {
      const o = others(skip)
      return p.add(new paper.Point(snapAxis('x', [p.x], o), snapAxis('y', [p.y], o)))
    }

    let poly: paper.Point[] = [], cursor: paper.Point | null = null

    const closePoly = () => {
      const st = useStore.getState()
      const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y)
      const x = Math.min(...xs), y = Math.min(...ys)
      const width = Math.max(...xs) - x, height = Math.max(...ys) - y
      if (poly.length < 3 || !width || !height) return
      const d = 'M' + poly.map((p) => `${p.x},${p.y}`).join('L') + 'Z'
      poly = []
      try {
        const shape = facetShape({ ...makeShape('path', new paper.Point(x, y)), width, height, d, stroke: null, fill: '#3e91ff' })
        st.edit((all) => [...all, shape])
        st.select([shape.id])
        st.setTool('select')
      } catch { alert('Could not triangulate that polygon. Try spacing the points further apart.'); draw() }
    }

    // Post-processing: artwork pixels go offscreen, get filtered, and are shown under the Paper canvas.
    const post = print.current!
    const source = document.createElement('canvas')
    const sourceCtx = source.getContext('2d', { willReadFrequently: true })!
    let frame = 0
    const filter = () => {
      frame = 0
      const fx = useFx.getState()
      if (fx.mode === 'off' || !source.width || !source.height) return
      const dpr = source.width / view.viewSize.width, o = view.projectToView(new paper.Point(0, 0))
      post.width = source.width; post.height = source.height
      const pixels = sourceCtx.getImageData(0, 0, source.width, source.height)
      post.getContext('2d')!.putImageData(applyFx(pixels, fx, view.zoom * dpr, o.x * dpr, o.y * dpr), 0, 0)
    }

    const draw = () => {
      if (useStore.getState().tool !== 'facet') poly = []
      const { shapes, selected } = useStore.getState()
      paper.project.activeLayer.removeChildren()
      const art = shapes.filter((s) => !s.hidden).map(makeItem)
      const printing = useFx.getState().mode !== 'off'
      post.style.display = printing ? '' : 'none'
      if (printing) {
        view.update() // render artwork alone, before selection handles and guides exist
        source.width = canvas.width; source.height = canvas.height
        if (source.width && source.height) sourceCtx.drawImage(canvas, 0, 0)
        art.forEach((item) => { item.visible = false })
        frame ||= requestAnimationFrame(filter)
      }
      const accent = new paper.Color('#3e91ff')
      const line = 1.5 / view.zoom
      const chosen = shapes.filter((s) => selected.includes(s.id) && !s.hidden)
      chosen.forEach((s) => {
        const box = new paper.Rectangle(s.x, s.y, s.width, s.height)
        const outline = new paper.Path.Rectangle(box)
        outline.strokeColor = accent
        outline.strokeWidth = line
        outline.rotate(s.rotation, box.center)
        if (s.iso) outline.transform(isoMatrix(s.iso, box.center))
        if (chosen.length === 1) outline.segments.forEach((seg) => {
          const dot = new paper.Path.Circle(seg.point, 4 / view.zoom)
          dot.fillColor = new paper.Color('#fff')
          dot.strokeColor = accent
          dot.strokeWidth = line
        })
      })
      if (drag?.mode === 'marquee') {
        const m = new paper.Path.Rectangle(drag.start, drag.end)
        m.strokeColor = accent
        m.strokeWidth = line
        m.fillColor = new paper.Color(0.24, 0.57, 1, 0.12)
      }
      if (poly.length) {
        const path = new paper.Path(cursor ? [...poly, cursor] : poly)
        path.strokeColor = accent
        path.strokeWidth = line
        poly.forEach((q) => { new paper.Path.Circle(q, 4 / view.zoom).fillColor = accent })
      }
      const v = view.bounds
      guides.forEach(({ axis, at }) => {
        const g = axis === 'x' ? new paper.Path.Line([at, v.top], [at, v.bottom]) : new paper.Path.Line([v.left, at], [v.right, at])
        g.strokeColor = new paper.Color('#ff3b7f')
        g.strokeWidth = 1 / view.zoom
      })
      // white artboard, kept outside Paper so effects and SVG export skip it
      const { size, grid } = useBoard.getState(), [, w, h] = sizes[size]
      const corner = view.projectToView(new paper.Point(0, 0)), step = 40 * view.zoom
      Object.assign(sheet.current!.style, {
        left: `${corner.x}px`, top: `${corner.y}px`, width: `${w * view.zoom}px`, height: `${h * view.zoom}px`,
        backgroundSize: `${step}px ${step}px`,
        backgroundImage: grid ? 'linear-gradient(to right, #0000001a 1px, transparent 1px), linear-gradient(to bottom, #0000001a 1px, transparent 1px)' : 'none'
      })
      // keep the dot grid locked to the canvas
      const o = view.projectToView(new paper.Point(0, 0))
      el.style.backgroundSize = `${24 * view.zoom}px ${24 * view.zoom}px`
      el.style.backgroundPosition = `${o.x}px ${o.y}px`
    }

    const local = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect()
      return new paper.Point(e.clientX - r.left, e.clientY - r.top)
    }
    const pan = (dx: number, dy: number) => {
      view.center = view.center.subtract(new paper.Point(dx, dy).divide(view.zoom))
      draw()
    }

    const down = (e: PointerEvent) => {
      (document.activeElement as HTMLElement | null)?.blur()
      canvas.setPointerCapture(e.pointerId)
      if (space || e.button === 1) { drag = { mode: 'pan', x: e.clientX, y: e.clientY }; return }
      if (e.button !== 0) return
      let p = view.viewToProject(local(e))
      const st = useStore.getState()
      if (st.tool === 'facet') {
        if (poly.length > 2 && p.getDistance(poly[0]) * view.zoom < 10) return closePoly()
        const q = snapPoint(p, [])
        guides = []
        if (!poly.length || q.getDistance(poly[poly.length - 1]) * view.zoom > 3) poly.push(q)
        draw()
        return
      }
      if (st.tool === 'select') {
        const s = hit(p, st.shapes)
        if (!s) {
          const base = e.shiftKey ? st.selected : []
          drag = { mode: 'marquee', start: p, end: p, base }
          st.select(base)
          return
        }
        let ids = st.selected
        if (e.shiftKey) ids = ids.includes(s.id) ? ids.filter((i) => i !== s.id) : [...ids, s.id]
        else if (!ids.includes(s.id)) ids = [s.id]
        st.select(ids)
        if (!ids.includes(s.id)) return
        const box = st.shapes.filter((i) => ids.includes(i.id)).map(boundsOf).reduce((a, b) => a.unite(b))
        drag = { mode: 'move', id: s.id, before: JSON.stringify(st.shapes), start: p, box, moved: false }
        return
      }
      const before = JSON.stringify(st.shapes)
      if (st.tool !== 'pen') p = snapPoint(p, [])
      guides = []
      const shape = makeShape(st.tool, p)
      if (st.tool === 'text') {
        st.edit((all) => [...all, { ...shape, text: 'Text', width: 64, height: 32 }])
        st.select([shape.id])
        st.setTool('select')
        return
      }
      if (st.tool === 'pen') shape.points = [{ x: 0, y: 0 }]
      st.live([...st.shapes, shape])
      st.select([shape.id])
      drag = { mode: 'draw', id: shape.id, before, start: p, trail: [p] }
    }

    const move = (e: PointerEvent) => {
      if (!drag && poly.length) { cursor = view.viewToProject(local(e)); draw() }
      if (!drag) return
      if (drag.mode === 'pan') {
        pan(e.clientX - drag.x, e.clientY - drag.y)
        drag.x = e.clientX; drag.y = e.clientY
        return
      }
      let p = view.viewToProject(local(e))
      const st = useStore.getState()
      guides = []
      if (drag.mode === 'marquee') {
        drag.end = p
        const area = new paper.Rectangle(drag.start, p), base = drag.base
        st.select(st.shapes.filter((s) => base.includes(s.id) || (!s.hidden && area.intersects(boundsOf(s)))).map((s) => s.id))
        return
      }
      if (drag.mode === 'move') {
        let d = p.subtract(drag.start)
        if (!drag.moved && d.length * view.zoom < 3) return
        drag.moved = true
        const b = drag.box, o = others(st.selected)
        d = d.add(new paper.Point(
          snapAxis('x', [b.left + d.x, b.center.x + d.x, b.right + d.x], o),
          snapAxis('y', [b.top + d.y, b.center.y + d.y, b.bottom + d.y], o)))
        const orig: Shape[] = JSON.parse(drag.before)
        st.live(orig.map((s) => st.selected.includes(s.id) ? { ...s, x: s.x + d.x, y: s.y + d.y } : s))
        return
      }
      const id = drag.id
      const pen = st.shapes.find((s) => s.id === id)?.type === 'pen'
      if (pen) drag.trail.push(p)
      else p = snapPoint(p, [id])
      const pts = pen ? drag.trail : [drag.start, p]
      const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y)
      const x = Math.min(...xs), y = Math.min(...ys)
      const width = Math.max(...xs) - x, height = Math.max(...ys) - y
      st.live(st.shapes.map((s) => s.id !== id ? s : {
        ...s, x, y, width, height,
        ...(pen && { points: pts.map((q) => ({ x: (q.x - x) / (width || 1), y: (q.y - y) / (height || 1) })) })
      }))
    }

    const up = () => {
      const done = drag
      drag = null
      guides = []
      const st = useStore.getState()
      if (done?.mode === 'move') {
        if (done.moved) st.commit(done.before)
      } else if (done?.mode === 'draw') {
        const s = st.shapes.find((i) => i.id === done.id)!
        if (s.width < 3 && s.height < 3) {
          st.live(s.type === 'pen' ? st.shapes.filter((i) => i !== s)
            : st.shapes.map((i) => i === s ? { ...i, width: 100, height: 100 } : i))
          if (s.type === 'pen') st.select([])
        }
        st.commit(done.before)
        if (s.type !== 'pen') st.setTool('select')
      }
      draw()
    }

    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (!e.ctrlKey && !e.metaKey) return pan(-e.deltaX, -e.deltaY)
      const at = local(e)
      const before = view.viewToProject(at)
      const delta = Math.max(-50, Math.min(50, e.deltaY))
      view.zoom = Math.max(0.1, Math.min(16, view.zoom * Math.exp(-delta * 0.005)))
      view.center = view.center.add(before.subtract(view.viewToProject(at)))
      draw()
    }

    const typing = (e: Event) => (e.target as HTMLElement).matches('input, textarea') || !!(e.target as HTMLElement).closest('dialog')
    const keydown = (e: KeyboardEvent) => {
      if (typing(e)) return
      const st = useStore.getState()
      if (e.code === 'Space') { e.preventDefault(); space = true; canvas.style.cursor = 'grab'; return }
      const key = e.key.toLowerCase()
      if (drag) return
      if (poly.length && e.key === 'Enter') { e.preventDefault(); closePoly(); return }
      if (poly.length && e.key === 'Escape') { poly = []; draw(); return }
      if (e.ctrlKey || e.metaKey) {
        if (key === 'z' || key === 'y') { e.preventDefault(); key === 'y' || e.shiftKey ? st.redo() : st.undo() }
        if (key === 'a') { e.preventDefault(); st.select(st.shapes.filter((i) => !i.hidden).map((i) => i.id)) }
        return
      }
      if (e.altKey) return
      const tool = ({ v: 'select', r: 'rectangle', o: 'ellipse', p: 'pen', t: 'text', f: 'facet' } as const)[e.key.toLowerCase() as 'v']
      if (tool) st.setTool(tool)
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected.length) {
        st.edit((all) => all.filter((i) => !st.selected.includes(i.id)))
        st.select([])
      }
    }
    const keyup = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e)) return
      e.preventDefault(); space = false; canvas.style.cursor = ''
    }
    const release = () => { space = false; canvas.style.cursor = '' }

    const fit = () => {
      const [, w, h] = sizes[useBoard.getState().size]
      const { width, height } = view.viewSize
      const side = width > 900 ? 500 : 32
      view.zoom = Math.max(0.05, Math.min((width - side) / w, (height - 180) / h))
      view.center = new paper.Point(w / 2, h / 2)
    }
    let fitted = false
    const unsubscribeBoard = useBoard.subscribe((now, old) => { if (now.size !== old.size) fit(); draw() })

    const resize = new ResizeObserver(() => {
      view.viewSize = new paper.Size(el.clientWidth, el.clientHeight)
      if (!fitted) { fit(); fitted = true }
      draw()
    })
    resize.observe(el)
    const unsubscribe = useStore.subscribe(draw)
    const unsubscribeFx = useFx.subscribe(draw)
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', release)
    return () => {
      resize.disconnect(); unsubscribeBoard(); unsubscribe(); unsubscribeFx(); cancelAnimationFrame(frame)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', release)
      paper.project.remove()
    }
  }, [])

  return (
    <div ref={host} className="absolute inset-0 bg-bg" style={{ backgroundImage: 'radial-gradient(var(--dot) 1px, transparent 1px)' }}>
      <div ref={sheet} aria-hidden className="pointer-events-none absolute bg-white shadow-xl shadow-black/20" />
      <canvas ref={print} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
      <canvas ref={ref} className="absolute inset-0 touch-none" />
    </div>
  )
}
