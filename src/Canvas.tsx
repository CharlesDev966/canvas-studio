import { useEffect, useRef } from 'react'
import paper from 'paper'
import { useStore, Shape, Point } from './store'
import { facetShape } from './facet'
import { renderShapes, boundsOf, isoMatrix } from './geometry'
import { importImage, isImage } from './assets'
import { fitText, defaultStyle } from './text'
import { expand, withGroups, cloneShapes, reparent, framePresets } from './ops'
import { applyFx, useFx } from './fx'

let count = 0
const MARK = 'canvas-studio:shapes'
let clipboard: Shape[] = []
const names = { frame: 'Frame', image: 'Image', rectangle: 'Rectangle', ellipse: 'Ellipse', pen: 'Path', text: 'Text', facet: 'Low-poly', path: 'Path' }

function makeShape(type: Shape['type'], p: Point): Shape {
  const line = type === 'pen'
  return {
    id: crypto.randomUUID(), type, name: `${names[type]} ${++count}`,
    x: p.x, y: p.y, width: 0, height: 0, rotation: 0,
    fill: line ? null : type === 'text' ? '#8e8e93' : type === 'frame' ? '#ffffff' : '#b9bbc2',
    stroke: line ? '#3e91ff' : null, strokeWidth: 2
  }
}

function contains(s: Shape, p: paper.Point) {
  if (s.iso || s.extrude) return boundsOf(s).contains(p)
  const c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2)
  const q = p.rotate(-s.rotation, c)
  const pad = 4 / paper.view.zoom
  return Math.abs(q.x - c.x) <= s.width / 2 + pad && Math.abs(q.y - c.y) <= s.height / 2 + pad
}

// Children win over their frame, and nothing is clickable where its frame clips it away.
function hit(p: paper.Point, shapes: Shape[]) {
  const byId = new Map(shapes.map((s) => [s.id, s]))
  const top = [...shapes].reverse().filter((s) => !s.hidden)
  const frames = top.filter((s) => s.type === 'frame')
  const rank = (s: Shape) => {
    const f = s.type === 'frame' ? s : s.parent ? byId.get(s.parent) : undefined
    return f ? shapes.indexOf(f) : shapes.indexOf(s)
  }
  const free = top.filter((s) => s.type !== 'frame').sort((a, b) => rank(b) - rank(a))
  const child = free.find((s) => {
    const f = s.parent ? byId.get(s.parent) : undefined
    if (f && (f.hidden || !contains(f, p))) return false
    // a frame stacked above hides what is under it
    if (frames.some((o) => o !== f && shapes.indexOf(o) > rank(s) && contains(o, p))) return false
    return contains(s, p)
  })
  return child ?? frames.find((s) => contains(s, p))
}

type Handle = { kind: 'corner' | 'radius'; sx: number; sy: number; at: paper.Point } | { kind: 'rotate'; at: paper.Point }

// Resize, rotate and corner-radius grips for one selected shape, in project space.
function handlesFor(s: Shape): Handle[] {
  if (s.iso || s.hidden) return []
  const z = paper.view.zoom
  const c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2)
  const at = (dx: number, dy: number) => c.add([dx, dy]).rotate(s.rotation, c)
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  const out: Handle[] = corners.map(([sx, sy]) => ({ kind: 'corner', sx, sy, at: at((sx * s.width) / 2, (sy * s.height) / 2) }))
  if (s.type !== 'frame') out.push({ kind: 'rotate', at: at(0, -s.height / 2 - 28 / z) })
  if ((s.type === 'rectangle' || s.type === 'image') && !s.facet && Math.min(s.width, s.height) * z > 48) {
    const max = Math.min(s.width, s.height) / 2
    const inset = Math.min(max, Math.max(s.radius ?? 0, 14 / z))
    corners.forEach(([sx, sy]) => out.push({ kind: 'radius', sx, sy, at: at(sx * (s.width / 2 - inset), sy * (s.height / 2 - inset)) }))
  }
  return out
}

function resizeShape(s: Shape, h: { sx: number; sy: number }, p: paper.Point, proportional: boolean): Shape {
  const c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2)
  const q = p.rotate(-s.rotation, c)
  const anchor = c.add([(-h.sx * s.width) / 2, (-h.sy * s.height) / 2])
  let width = Math.max(1, (q.x - anchor.x) * h.sx), height = Math.max(1, (q.y - anchor.y) * h.sy)
  if ((proportional || s.type === 'text') && s.width && s.height) {
    const k = Math.max(width / s.width, height / s.height)
    width = s.width * k; height = s.height * k
  }
  // keep the opposite corner fixed on screen, even when rotated
  const centre = anchor.add([(h.sx * width) / 2, (h.sy * height) / 2]).rotate(s.rotation, c)
  const next = { ...s, x: centre.x - width / 2, y: centre.y - height / 2, width, height }
  if (s.type !== 'text') return next
  const k = width / s.width, st = s.style ?? defaultStyle
  return { ...next, style: { ...st, fontSize: st.fontSize * k, letterSpacing: st.letterSpacing * k } }
}

export default function Canvas() {
  const host = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLCanvasElement>(null)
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
      | { mode: 'move'; id: string; before: string; base: string; ids: Set<string>; start: paper.Point; box: Box; moved: boolean; tap: boolean }
      | { mode: 'handle'; handle: Handle; shape: Shape; before: string; turn: number }
      | { mode: 'marquee'; start: paper.Point; end: paper.Point; base: string[]; frame?: string }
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
      const art = renderShapes(shapes)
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
      shapes.filter((s) => s.type === 'frame' && !s.hidden).forEach((f) => {
        const label = new paper.PointText({ point: [f.x, f.y - 6 / view.zoom], content: f.name, fontSize: 12 / view.zoom })
        label.fillColor = selected.includes(f.id) ? accent : new paper.Color('#8e8e93')
      })
      const chosen = shapes.filter((s) => selected.includes(s.id) && !s.hidden)
      chosen.forEach((s) => {
        const box = new paper.Rectangle(s.x, s.y, s.width, s.height)
        const outline = new paper.Path.Rectangle(box)
        outline.strokeColor = accent
        outline.strokeWidth = line
        outline.rotate(s.rotation, box.center)
        if (s.iso) outline.transform(isoMatrix(s.iso, box.center))
      })
      if (chosen.length === 1) {
        const grips = handlesFor(chosen[0])
        const spin = grips.find((h) => h.kind === 'rotate')
        if (spin) {
          const stem = new paper.Path.Line(spin.at, grips[0].at.add(grips[1].at).divide(2))
          stem.strokeColor = accent
          stem.strokeWidth = line
        }
        grips.forEach((h) => {
          const dot = h.kind === 'corner'
            ? new paper.Path.Rectangle(new paper.Rectangle(h.at.subtract(4 / view.zoom), new paper.Size(8 / view.zoom, 8 / view.zoom)))
            : new paper.Path.Circle(h.at, (h.kind === 'rotate' ? 5 : 3.5) / view.zoom)
          if (h.kind === 'corner') dot.rotate(chosen[0].rotation, h.at)
          dot.fillColor = h.kind === 'radius' ? accent : new paper.Color('#fff')
          dot.strokeColor = h.kind === 'radius' ? new paper.Color('#fff') : accent
          dot.strokeWidth = line
        })
      }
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

    // Alt-drag moves fresh copies and leaves the originals behind.
    const startMove = (id: string, start: paper.Point, selected: string[], copy: boolean) => {
      const st = useStore.getState()
      const before = JSON.stringify(st.shapes)
      let shapes = st.shapes, ids = expand(shapes, selected)
      if (copy) {
        const originals = shapes.filter((i) => ids.has(i.id))
        const copies = cloneShapes(originals)
        const map = new Map(originals.map((o, i) => [o.id, copies[i].id]))
        shapes = [...shapes, ...copies]
        id = map.get(id)!
        selected = selected.map((i) => map.get(i)!)
        ids = new Set(copies.map((i) => i.id))
        st.live(shapes)
        st.select(selected)
      }
      const box = shapes.filter((i) => ids.has(i.id)).map(boundsOf).reduce((a, b) => a.unite(b))
      drag = { mode: 'move', id, before, base: JSON.stringify(shapes), ids, start, box, moved: false, tap: !copy }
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
        const single = st.selected.length === 1 ? st.shapes.find((i) => i.id === st.selected[0]) : undefined
        const handle = single && [...handlesFor(single)].reverse().find((h) => h.at.getDistance(p) * view.zoom < 8)
        if (single && handle) {
          const centre = new paper.Point(single.x + single.width / 2, single.y + single.height / 2)
          drag = { mode: 'handle', handle, shape: single, before: JSON.stringify(st.shapes), turn: single.rotation - p.subtract(centre).angle }
          return
        }
        const label = st.shapes.find((f) => f.type === 'frame' && !f.hidden &&
          new paper.Rectangle(f.x, f.y - 20 / view.zoom, Math.min(f.width, 140 / view.zoom), 20 / view.zoom).contains(p))
        const s = label ?? hit(p, st.shapes)
        // dragging on empty frame space draws a marquee; a plain click selects the frame
        const blank = s?.type === 'frame' && !label && !st.selected.includes(s.id)
        if (!s || blank) {
          const base = e.shiftKey ? st.selected : []
          drag = { mode: 'marquee', start: p, end: p, base, frame: s?.id }
          st.select(base)
          return
        }
        // Ctrl/Cmd-click reaches one member of a group
        const unit = e.ctrlKey || e.metaKey ? [s.id] : withGroups(st.shapes, [s.id])
        let ids = st.selected
        if (e.shiftKey) ids = ids.includes(s.id) ? ids.filter((i) => !unit.includes(i)) : [...ids, ...unit]
        else if (!ids.includes(s.id) || e.ctrlKey || e.metaKey) ids = unit
        st.select(ids)
        if (!ids.includes(s.id)) return
        startMove(s.id, p, ids, e.altKey)
        return
      }
      const before = JSON.stringify(st.shapes)
      if (st.tool !== 'pen') p = snapPoint(p, [])
      guides = []
      const shape = makeShape(st.tool, p)
      if (st.tool === 'text') {
        const text = fitText({ ...shape, text: 'Text', style: defaultStyle })
        st.edit((all) => reparent([...all, text], new Set([text.id])))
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
        const found = st.shapes.filter((s) => base.includes(s.id) || (!s.hidden &&
          (s.type === 'frame' ? area.contains(boundsOf(s)) : area.intersects(boundsOf(s))))).map((s) => s.id)
        st.select(withGroups(st.shapes, found))
        return
      }
      if (drag.mode === 'move') {
        let d = p.subtract(drag.start)
        if (!drag.moved && d.length * view.zoom < 3) return
        drag.moved = true
        const b = drag.box, ids = drag.ids, o = others([...ids])
        d = d.add(new paper.Point(
          snapAxis('x', [b.left + d.x, b.center.x + d.x, b.right + d.x], o),
          snapAxis('y', [b.top + d.y, b.center.y + d.y, b.bottom + d.y], o)))
        const orig: Shape[] = JSON.parse(drag.base)
        st.live(orig.map((s) => ids.has(s.id) ? { ...s, x: s.x + d.x, y: s.y + d.y } : s))
        return
      }
      if (drag.mode === 'handle') {
        const { handle, shape, turn } = drag
        const c = new paper.Point(shape.x + shape.width / 2, shape.y + shape.height / 2)
        let next = shape
        if (handle.kind === 'corner') next = resizeShape(shape, handle, p, e.shiftKey)
        else if (handle.kind === 'rotate') {
          let angle = p.subtract(c).angle + turn
          if (e.shiftKey) angle = Math.round(angle / 15) * 15
          next = { ...shape, rotation: Math.round(((((angle + 180) % 360) + 360) % 360 - 180) * 10) / 10 }
        } else {
          const q = p.rotate(-shape.rotation, c).subtract(c)
          const inset = (shape.width / 2 - q.x * handle.sx + shape.height / 2 - q.y * handle.sy) / 2
          next = { ...shape, radius: Math.round(Math.max(0, Math.min(inset, shape.width / 2, shape.height / 2))) }
        }
        st.live(st.shapes.map((s) => (s.id === next.id ? next : s)))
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
        if (done.moved) st.live(reparent(st.shapes, done.ids))
        else if (!done.tap) { st.live(JSON.parse(done.before)); st.select([]) } // Alt-click without dragging
        st.commit(done.before)
      } else if (done?.mode === 'marquee') {
        if (done.frame && done.end === done.start) st.select([...done.base, done.frame])
      } else if (done?.mode === 'handle') {
        if (done.shape.type === 'frame') st.live(reparent(st.shapes, new Set(st.shapes.filter((i) => !i.parent).map((i) => i.id))))
        st.commit(done.before)
      } else if (done?.mode === 'draw') {
        const s = st.shapes.find((i) => i.id === done.id)!
        if (s.width < 3 && s.height < 3) {
          st.live(s.type === 'pen' ? st.shapes.filter((i) => i !== s)
            : st.shapes.map((i) => i === s ? { ...i, width: 100, height: 100 } : i))
          if (s.type === 'pen') st.select([])
        }
        const now = useStore.getState().shapes
        // a new frame adopts the loose shapes it was drawn around
        useStore.getState().live(reparent(now, new Set(s.type === 'frame' ? now.filter((i) => !i.parent).map((i) => i.id) : [s.id])))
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

    const typing = (e: Event) => (e.target as HTMLElement).matches('input, textarea, select') || !!(e.target as HTMLElement).closest('dialog')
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
        if (key === 'd') { e.preventDefault(); duplicate() }
        if (key === 'g') { e.preventDefault(); group(!e.shiftKey) }
        return
      }
      const step = e.shiftKey ? 10 : 1
      const nudge = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[e.key]
      if (nudge && st.selected.length) {
        e.preventDefault()
        const ids = expand(st.shapes, st.selected)
        st.edit((all) => reparent(all.map((i) => (ids.has(i.id) ? { ...i, x: i.x + nudge[0], y: i.y + nudge[1] } : i)), ids), `nudge${st.selected}`)
        return
      }
      if (e.altKey) return
      const tool = ({ v: 'select', a: 'frame', r: 'rectangle', o: 'ellipse', p: 'pen', t: 'text', f: 'facet' } as const)[key as 'v']
      if (tool) st.setTool(tool)
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected.length) { e.preventDefault(); remove() }
    }

    const remove = () => {
      const st = useStore.getState(), ids = expand(st.shapes, st.selected)
      st.edit((all) => all.filter((i) => !ids.has(i.id)))
      st.select([])
    }
    const selection = () => {
      const st = useStore.getState(), ids = expand(st.shapes, st.selected)
      return st.shapes.filter((i) => ids.has(i.id))
    }
    // Adds copies and selects the ones that stand for what was selected (not a frame's children).
    const add = (list: Shape[]) => {
      if (!list.length) return
      const st = useStore.getState(), copies = cloneShapes(list)
      const ids = new Set(copies.map((i) => i.id))
      st.edit((all) => {
        const next = [...all, ...copies.map((c) => (c.parent && !ids.has(c.parent) && !all.some((f) => f.id === c.parent) ? { ...c, parent: undefined } : c))]
        return next
      })
      st.select(copies.filter((c) => !c.parent || !ids.has(c.parent)).map((c) => c.id))
    }
    const duplicate = () => add(selection())
    const group = (on: boolean) => {
      const st = useStore.getState()
      const ids = st.shapes.filter((i) => st.selected.includes(i.id) && i.type !== 'frame').map((i) => i.id)
      if (on && ids.length < 2) return
      const id = on ? crypto.randomUUID() : undefined
      st.edit((all) => all.map((i) => (ids.includes(i.id) ? { ...i, group: id } : i)))
    }

    const copy = (e: ClipboardEvent) => {
      if (typing(e) || !useStore.getState().selected.length) return
      e.preventDefault()
      clipboard = structuredClone(selection())
      e.clipboardData?.setData('text/plain', MARK)
      if (e.type === 'cut') remove()
    }
    const paste = (e: ClipboardEvent) => {
      if (typing(e)) return
      if (e.clipboardData?.getData('text/plain') === MARK) { e.preventDefault(); add(clipboard); return }
      const files = [...(e.clipboardData?.files ?? [])].filter(isImage)
      if (files.length) { e.preventDefault(); place(files, view.center, false) }
    }

    // An image dropped on a vector shape is clipped into it; otherwise it becomes its own layer.
    const place = async (files: File[], at: paper.Point, mayFill: boolean) => {
      for (const [n, file] of files.entries()) {
        let asset
        try { asset = await importImage(file) } catch { alert(`Could not read ${file.name}.`); continue }
        const st = useStore.getState()
        const target = mayFill && files.length === 1 ? hit(at, st.shapes) : undefined
        if (target && !['frame', 'text', 'pen'].includes(target.type)) {
          st.edit((all) => all.map((i) => (i.id === target.id ? { ...i, image: asset.id, facet: undefined } : i)))
          st.select([target.id])
          continue
        }
        const k = Math.min(1, (target?.type === 'frame' ? Math.min(target.width, target.height) : 512) / Math.max(asset.width, asset.height))
        const width = asset.width * k, height = asset.height * k
        const p = at.add([n * 24, n * 24]).subtract([width / 2, height / 2])
        const shape: Shape = { ...makeShape('image', p), name: file.name.replace(/\.[^.]+$/, '') || 'Image', width, height, fill: null, strokeWidth: 0, image: asset.id }
        st.edit((all) => reparent([...all, shape], new Set([shape.id])))
        st.select([shape.id])
      }
      useStore.getState().setTool('select')
    }
    const dragover = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault() // otherwise the browser leaves the app to open the file
      const onCanvas = el.contains(e.target as Node)
      place([...e.dataTransfer.files].filter(isImage), onCanvas ? view.viewToProject(local(e)) : view.center, onCanvas)
    }
    const picked = (e: Event) => place((e as CustomEvent<File[]>).detail.filter(isImage), view.center, false)

    // Drop a preset frame beside existing frames and zoom to show it.
    const addFrame = (e: Event) => {
      const preset = framePresets[(e as CustomEvent<number>).detail]
      const st = useStore.getState()
      const frames = st.shapes.filter((i) => i.type === 'frame')
      const x = frames.length ? Math.max(...frames.map((f) => f.x + f.width)) + 80 : Math.round(view.center.x - preset.width / 2)
      const y = frames.length ? frames[0].y : Math.round(view.center.y - preset.height / 2)
      const shape: Shape = { ...makeShape('frame', new paper.Point(x, y)), width: preset.width, height: preset.height, name: `${preset.name} ${frames.length + 1}`, strokeWidth: 0 }
      view.zoom = Math.max(0.1, Math.min(1, (el.clientHeight - 180) / preset.height, (el.clientWidth - 500) / preset.width))
      view.center = new paper.Point(x + preset.width / 2, y + preset.height / 2)
      st.edit((all) => [...all, shape])
      st.select([shape.id])
      st.setTool('select')
    }

    const keyup = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e)) return
      e.preventDefault(); space = false; canvas.style.cursor = ''
    }
    const release = () => { space = false; canvas.style.cursor = '' }

    const resize = new ResizeObserver(() => {
      view.viewSize = new paper.Size(el.clientWidth, el.clientHeight)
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
    window.addEventListener('copy', copy)
    window.addEventListener('cut', copy)
    window.addEventListener('paste', paste)
    window.addEventListener('dragover', dragover)
    window.addEventListener('drop', drop)
    window.addEventListener('studio:images', picked)
    window.addEventListener('studio:frame', addFrame)
    return () => {
      resize.disconnect(); unsubscribe(); unsubscribeFx(); cancelAnimationFrame(frame)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', release)
      window.removeEventListener('copy', copy)
      window.removeEventListener('cut', copy)
      window.removeEventListener('paste', paste)
      window.removeEventListener('dragover', dragover)
      window.removeEventListener('drop', drop)
      window.removeEventListener('studio:images', picked)
      window.removeEventListener('studio:frame', addFrame)
      paper.project.remove()
    }
  }, [])

  return (
    <div ref={host} className="absolute inset-0 bg-bg" style={{ backgroundImage: 'radial-gradient(var(--dot) 1px, transparent 1px)' }}>
      <canvas ref={print} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
      <canvas ref={ref} className="absolute inset-0 touch-none" />
    </div>
  )
}
