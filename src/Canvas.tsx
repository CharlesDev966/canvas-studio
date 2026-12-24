import { useEffect, useRef } from 'react'
import paper from 'paper'
import { useStore, Shape, Point } from './store'
import { facetShape } from './facet'
import { makeItem, boundsOf, isoMatrix, images, owners, render, withKids } from './geometry'
import { N, pathOf, fit as fitNodes, toNodes, insertAt, constrain, overlay } from './pen'
import { applyFx, useFx } from './fx'
import { useBoard, sizes } from './board'
import { paths } from './icons'

let count = 0
let clipboard: Shape[] = []
const names = { rectangle: 'Rectangle', ellipse: 'Ellipse', pen: 'Path', text: 'Text', facet: 'Low-poly', path: 'Path', frame: 'Frame', image: 'Image' }

function makeShape(type: Shape['type'], p: Point): Shape {
  const line = type === 'pen'
  return {
    id: crypto.randomUUID(), type, name: `${names[type]} ${++count}`,
    x: p.x, y: p.y, width: 0, height: 0, rotation: 0,
    fill: line ? null : type === 'frame' ? '#ffffff' : type === 'text' ? '#8e8e93' : '#b9bbc2',
    stroke: line ? '#3e91ff' : null, strokeWidth: 2
  }
}

function hit(p: paper.Point, shapes: Shape[]) {
  const own = owners(shapes), back = [...shapes].reverse()
  return [...back.filter((s) => s.type !== 'frame'), ...back.filter((s) => s.type === 'frame')].find((s) => {
    const f = own.get(s.id)
    if (s.hidden || s.locked || (f && !new paper.Rectangle(f.x, f.y, f.width, f.height).contains(p))) return false
    if (s.iso || s.extrude) return boundsOf(s).contains(p)
    const c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2)
    const q = p.rotate(-s.rotation, c)
    const pad = 4 / paper.view.zoom
    return Math.abs(q.x - c.x) <= s.width / 2 + pad && Math.abs(q.y - c.y) <= s.height / 2 + pad
  })
}

const spin = (x: number, y: number, a: number) => new paper.Point(x, y).rotate(a, new paper.Point(0, 0))
const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]]

// Handles for one flat shape. Kinds 0-3 are corners.
function handles(s: Shape) {
  if (s.iso) return []
  const z = paper.view.zoom, c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2)
  const at = (x: number, y: number) => c.add(spin(x, y, s.rotation))
  const list: { kind: number | 'rotate' | 'radius'; point: paper.Point }[] =
    signs.map(([x, y], i) => ({ kind: i, point: at(x * s.width / 2, y * s.height / 2) }))
  if (s.type !== 'frame') list.push({ kind: 'rotate', point: at(0, -s.height / 2 - 24 / z) })
  if (s.type === 'rectangle' && !s.facet && Math.min(s.width, s.height) * z > 40) {
    const d = Math.max(Math.min(s.radius ?? 0, s.width / 2, s.height / 2), 14 / z)
    list.push({ kind: 'radius', point: at(d - s.width / 2, d - s.height / 2) })
  }
  return list
}

function reshape(o: Shape, kind: number | 'rotate' | 'radius', start: paper.Point, p: paper.Point, shift: boolean): Partial<Shape> {
  const c = new paper.Point(o.x + o.width / 2, o.y + o.height / 2)
  if (kind === 'rotate') {
    const a = p.subtract(c).angle + 90
    return { rotation: shift ? Math.round(a / 15) * 15 : a }
  }
  const local = (q: paper.Point) => q.subtract(c).rotate(-o.rotation, new paper.Point(0, 0))
  if (kind === 'radius') {
    const a = local(start), b = local(p)
    const r = (o.radius ?? 0) + (b.x - a.x + b.y - a.y) / 2
    return { radius: Math.max(0, Math.min(r, o.width / 2, o.height / 2)) }
  }
  const [sx, sy] = signs[kind]
  const anchor = c.add(spin(-sx * o.width / 2, -sy * o.height / 2, o.rotation))
  const v = p.subtract(anchor).rotate(-o.rotation, new paper.Point(0, 0))
  let width = Math.max(1, v.x * sx), height = Math.max(1, v.y * sy)
  if (shift && o.width && o.height) {
    const k = Math.max(width / o.width, height / o.height)
    width = o.width * k; height = o.height * k
  }
  const mid = anchor.add(spin(sx * width / 2, sy * height / 2, o.rotation))
  return { x: mid.x - width / 2, y: mid.y - height / 2, width, height }
}

function copies(list: Shape[], offset: number): Shape[] {
  const groups = new Map<string, string>()
  const frame = list.find((s) => s.type === 'frame')
  return list.map((s) => {
    if (s.group && !groups.has(s.group)) groups.set(s.group, crypto.randomUUID())
    return { ...s, id: crypto.randomUUID(), name: `${s.name} copy`, group: s.group && groups.get(s.group), x: s.x + (frame && offset ? frame.width + 40 : offset), y: s.y + (frame ? 0 : offset) }
  })
}

const withGroups = (all: Shape[], ids: string[]) => {
  const groups = new Set(all.filter((s) => s.group && ids.includes(s.id)).map((s) => s.group))
  return all.filter((s) => ids.includes(s.id) || (!s.hidden && groups.has(s.group))).map((s) => s.id)
}

function cursorFor(tool: keyof typeof paths) {
  if (tool === 'select') return 'default'
  const d = paths[tool]
  const art = tool === 'pen'
    ? `<path transform='translate(1 1)' d='${d}' fill='black' stroke='white' stroke-width='.8' fill-rule='evenodd'/>`
    : `<path d='M6 0v12M0 6h12' stroke='black'/><g transform='translate(10 10) scale(.85)' fill='none'><path d='${d}' stroke='white' stroke-width='4'/><path d='${d}' stroke='black' stroke-width='1.8'/></g>`
  const spot = tool === 'pen' ? '2 23' : '6 6'
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'>${art}</svg>`)}") ${spot}, crosshair`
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
      | { mode: 'move'; id: string; before: string; base: string; alt: boolean; start: paper.Point; box: Box; moved: boolean }
      | { mode: 'gizmo'; kind: number | 'rotate' | 'radius'; orig: Shape; before: string; start: paper.Point }
      | { mode: 'marquee'; start: paper.Point; end: paper.Point; base: string[] }
      | { mode: 'draw'; id: string; before: string; start: paper.Point; trail: paper.Point[] }
      | { mode: 'anchor'; index: number; closing: boolean }
      | { mode: 'node'; id: string; index: number; part: 0 | 2 | 4; orig: N[]; closed: boolean; before: string; start: paper.Point; changed: boolean }
      | null = null
    let pen: N[] | null = null, active = -1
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

    const commitPen = (nodes: N[], closed: boolean) => {
      if (nodes.length < 2) return draw()
      const shape = { ...makeShape('pen', new paper.Point(0, 0)), ...fitNodes(nodes, closed) } as Shape
      useStore.getState().edit((all) => [...all, shape])
      useStore.getState().select([shape.id])
    }
    const finishPen = (closed: boolean) => { const nodes = pen; pen = null; cursor = null; if (nodes) commitPen(nodes, closed) }
    const nearStart = (p: paper.Point) => !!pen && pen.length > 1 && p.getDistance(new paper.Point(pen[0][0], pen[0][1])) * view.zoom < 9
    // shift locks the next anchor to 45° from the last one
    const aim = (p: paper.Point, shift: boolean) => {
      if (!shift || !pen?.length) return p
      const last = new paper.Point(pen[pen.length - 1][0], pen[pen.length - 1][1])
      return last.add(constrain(p.subtract(last)))
    }
    const single = () => {
      const st = useStore.getState()
      return st.selected.length === 1 ? st.shapes.find((s) => s.id === st.selected[0] && !s.hidden) : undefined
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
      const art = render(shapes)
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
      const tool = useStore.getState().tool
      if (!space) canvas.style.cursor = cursorFor(tool)
      if (tool !== 'pen' && pen) { const nodes = pen; pen = null; queueMicrotask(() => commitPen(nodes, false)) }
      const editing = tool === 'direct' && selected.length === 1 ? shapes.find((s) => s.id === selected[0] && !s.hidden) : undefined
      const vector = editing && toNodes(editing)
      if (vector) overlay(vector.nodes, vector.closed, active, view.zoom)
      if (pen) {
        const snapped = cursor && nearStart(cursor)
        if (cursor && drag?.mode !== 'anchor') {
          const next = snapped ? pen[0] : [cursor.x, cursor.y, 0, 0, 0, 0]
          const preview = pathOf([pen[pen.length - 1], next])
          preview.strokeColor = accent
          preview.strokeWidth = line
        }
        overlay(pen, false, pen.length - 1, view.zoom)
        if (snapped) {
          const ring = new paper.Path.Circle(new paper.Point(pen[0][0], pen[0][1]), 9 / view.zoom)
          ring.strokeColor = accent
          ring.strokeWidth = line
        }
      }
      const chosen = tool === 'direct' || pen ? [] : shapes.filter((s) => selected.includes(s.id) && !s.hidden)
      chosen.forEach((s) => {
        const box = new paper.Rectangle(s.x, s.y, s.width, s.height)
        const outline = new paper.Path.Rectangle(box)
        outline.strokeColor = accent
        outline.strokeWidth = line
        outline.rotate(s.rotation, box.center)
        if (s.iso) outline.transform(isoMatrix(s.iso, box.center))
        if (chosen.length === 1) handles(s).forEach((h) => {
          const dot = new paper.Path.Circle(h.point, 5 / view.zoom)
          dot.fillColor = new paper.Color(h.kind === 'radius' ? '#ffb000' : '#fff')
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
      if (st.tool === 'pen') {
        if (nearStart(p)) { drag = { mode: 'anchor', index: 0, closing: true }; return }
        let q = aim(p, e.shiftKey)
        if (!e.shiftKey) { q = snapPoint(q, []); guides = [] }
        if (!pen) { pen = []; st.select([]) }
        pen.push([q.x, q.y, 0, 0, 0, 0])
        drag = { mode: 'anchor', index: pen.length - 1, closing: false }
        draw()
        return
      }
      if (st.tool === 'direct') {
        const one = single(), v = one && toNodes(one)
        if (one && v) {
          const near = (x: number, y: number) => p.getDistance(new paper.Point(x, y)) * view.zoom < 8
          let nodes = v.nodes, index = -1, part: 0 | 2 | 4 = 0, changed = false
          nodes.forEach((n, i) => { for (const k of [2, 4] as const) if ((n[k] || n[k + 1]) && near(n[0] + n[k], n[1] + n[k + 1])) { index = i; part = k } })
          if (index < 0) index = nodes.findIndex((n) => near(n[0], n[1]))
          if (index < 0) {
            const added = insertAt(nodes, v.closed, p, 7 / view.zoom)
            if (added) { nodes = added.nodes; index = added.index; changed = true }
          }
          if (index >= 0) {
            active = index
            drag = { mode: 'node', id: one.id, index, part, orig: nodes, closed: v.closed, before: JSON.stringify(st.shapes), start: p, changed }
            if (changed) st.live(st.shapes.map((s) => s.id === one.id ? { ...s, ...fitNodes(nodes, v.closed) } : s))
            else draw()
            return
          }
        }
        active = -1
        const s = hit(p, st.shapes)
        st.select(s ? [s.id] : [])
        return
      }
      if (st.tool === 'select') {
        const one = st.selected.length === 1 ? st.shapes.find((i) => i.id === st.selected[0] && !i.hidden) : undefined
        const h = one && handles(one).find((i) => i.point.getDistance(p) * view.zoom < (e.pointerType === 'touch' ? 22 : 9))
        if (one && h) { drag = { mode: 'gizmo', kind: h.kind, orig: one, before: JSON.stringify(st.shapes), start: p }; return }
        const s = hit(p, st.shapes)
        if (!s) {
          const base = e.shiftKey ? st.selected : []
          drag = { mode: 'marquee', start: p, end: p, base }
          st.select(base)
          return
        }
        let ids = st.selected
        if (e.shiftKey) ids = ids.includes(s.id) ? ids.filter((i) => !withGroups(st.shapes, [s.id]).includes(i)) : [...ids, ...withGroups(st.shapes, [s.id])]
        else if (!ids.includes(s.id)) ids = withGroups(st.shapes, [s.id])
        st.select(ids)
        if (!ids.includes(s.id)) return
        const box = st.shapes.filter((i) => ids.includes(i.id)).map(boundsOf).reduce((a, b) => a.unite(b))
        drag = { mode: 'move', id: s.id, before: JSON.stringify(st.shapes), base: JSON.stringify(st.shapes), alt: e.altKey, start: p, box, moved: false }
        return
      }
      const before = JSON.stringify(st.shapes)
      if (st.tool !== 'pencil') p = snapPoint(p, [])
      guides = []
      const shape = makeShape(st.tool === 'pencil' ? 'pen' : st.tool, p)
      if (st.tool === 'pencil') shape.name = `Pencil ${count}`
      if (st.tool === 'text') {
        st.edit((all) => [...all, { ...shape, text: 'Text', width: 64, height: 32 }])
        st.select([shape.id])
        st.setTool('select')
        return
      }
      if (st.tool === 'pencil') shape.points = [{ x: 0, y: 0 }]
      st.live(st.tool === 'frame' ? [shape, ...st.shapes] : [...st.shapes, shape])
      st.select([shape.id])
      drag = { mode: 'draw', id: shape.id, before, start: p, trail: [p] }
    }

    const move = (e: PointerEvent) => {
      if (!drag && pen) { cursor = aim(view.viewToProject(local(e)), e.shiftKey); draw() }
      if (drag?.mode === 'anchor' && pen) {
        const n = pen[drag.index]
        let v = view.viewToProject(local(e)).subtract(new paper.Point(n[0], n[1]))
        if (e.shiftKey) v = constrain(v)
        if (v.length * view.zoom < 3) v = new paper.Point(0, 0)
        // closing drags aim the incoming handle; Alt leaves the other side alone
        const [mine, other] = drag.closing ? [2, 4] : [4, 2], sign = drag.closing ? -1 : 1
        n[mine] = v.x * sign; n[mine + 1] = v.y * sign
        if (!e.altKey) { n[other] = -v.x * sign; n[other + 1] = -v.y * sign }
        draw()
        return
      }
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
      if (drag.mode === 'anchor') return
      if (drag.mode === 'node') {
        const { id, index, part, orig, closed, start } = drag
        if (!drag.changed && p.getDistance(start) * view.zoom < 3) return
        drag.changed = true
        const nodes = orig.map((n) => [...n]), n = nodes[index]
        if (!part) {
          let d = p.subtract(start)
          if (e.shiftKey) d = constrain(d)
          n[0] += d.x; n[1] += d.y
        } else {
          let v = p.subtract(new paper.Point(n[0], n[1]))
          if (e.shiftKey) v = constrain(v)
          const other = part === 2 ? 4 : 2, length = Math.hypot(n[other], n[other + 1])
          n[part] = v.x; n[part + 1] = v.y
          if (!e.altKey && length && v.length) { n[other] = -v.x / v.length * length; n[other + 1] = -v.y / v.length * length }
        }
        st.live(st.shapes.map((s) => s.id === id ? { ...s, ...fitNodes(nodes, closed) } : s))
        return
      }
      if (drag.mode === 'gizmo') {
        const { orig, kind, start } = drag, patch = reshape(orig, kind, start, p, e.shiftKey || (orig.type === 'image' && typeof kind === 'number'))
        st.live(st.shapes.map((s) => s.id === orig.id ? { ...s, ...patch } : s))
        return
      }
      if (drag.mode === 'marquee') {
        drag.end = p
        const area = new paper.Rectangle(drag.start, p), base = drag.base
        st.select(withGroups(st.shapes, st.shapes.filter((s) => base.includes(s.id) || (!s.hidden && !s.locked && (s.type === 'frame' ? area.contains(boundsOf(s)) : area.intersects(boundsOf(s))))).map((s) => s.id)))
        return
      }
      if (drag.mode === 'move') {
        let d = p.subtract(drag.start)
        if (!drag.moved && d.length * view.zoom < 3) return
        drag.moved = true
        let ids = withKids(JSON.parse(drag.base), st.selected)
        if (drag.alt) {
          const all: Shape[] = JSON.parse(drag.base), added = copies(all.filter((s) => ids.includes(s.id)), 0)
          drag.base = JSON.stringify([...all, ...added]); drag.alt = false
          ids = added.map((s) => s.id)
          st.select(ids)
        }
        const b = drag.box, o = others(st.selected)
        d = d.add(new paper.Point(
          snapAxis('x', [b.left + d.x, b.center.x + d.x, b.right + d.x], o),
          snapAxis('y', [b.top + d.y, b.center.y + d.y, b.bottom + d.y], o)))
        const orig: Shape[] = JSON.parse(drag.base)
        st.live(orig.map((s) => ids.includes(s.id) ? { ...s, x: s.x + d.x, y: s.y + d.y } : s))
        return
      }
      const id = drag.id
      const free = st.shapes.find((s) => s.id === id)?.type === 'pen'
      if (free) drag.trail.push(p)
      else p = snapPoint(p, [id])
      const pts = free ? drag.trail : [drag.start, p]
      const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y)
      const x = Math.min(...xs), y = Math.min(...ys)
      const width = Math.max(...xs) - x, height = Math.max(...ys) - y
      st.live(st.shapes.map((s) => s.id !== id ? s : {
        ...s, x, y, width, height,
        ...(free && { points: pts.map((q) => ({ x: (q.x - x) / (width || 1), y: (q.y - y) / (height || 1) })) })
      }))
    }

    const up = () => {
      const done = drag
      drag = null
      guides = []
      const st = useStore.getState()
      if (done?.mode === 'anchor') { if (done.closing) finishPen(true) }
      else if (done?.mode === 'node') { if (done.changed) st.commit(done.before) }
      else if (done?.mode === 'gizmo') st.commit(done.before)
      else if (done?.mode === 'move') {
        if (done.moved) st.commit(done.before)
      } else if (done?.mode === 'draw') {
        const s = st.shapes.find((i) => i.id === done.id)!
        if (s.width < 3 && s.height < 3) {
          st.live(s.type === 'pen' ? st.shapes.filter((i) => i !== s)
            : st.shapes.map((i) => i !== s ? i : s.type === 'frame'
            ? { ...i, width: sizes[useBoard.getState().size][1], height: sizes[useBoard.getState().size][2] } : { ...i, width: 100, height: 100 }))
          if (s.type === 'pen') st.select([])
        }
        st.commit(done.before)
        if (s.type !== 'pen') st.setTool('select')
      }
      draw()
    }

    const zoomAt = (at: paper.Point, factor: number) => {
      const before = view.viewToProject(at)
      view.zoom = Math.max(0.05, Math.min(16, view.zoom * factor))
      view.center = view.center.add(before.subtract(view.viewToProject(at)))
      draw()
    }
    const zoomStep = (factor: number) => zoomAt(new paper.Point(view.viewSize.width / 2, view.viewSize.height / 2), factor)
    const onZoom = (e: Event) => zoomStep((e as CustomEvent<number>).detail)

    // Two fingers pinch and pan. Whatever the first finger started is rolled back.
    const fingers = new Map<number, paper.Point>()
    let pinching = false
    let snapshot: (() => void) | null = null
    const gesture = () => {
      const [a, b] = [...fingers.values()]
      return { mid: a.add(b).divide(2), gap: a.getDistance(b) }
    }
    const touchDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return down(e)
      fingers.set(e.pointerId, local(e))
      canvas.setPointerCapture(e.pointerId)
      if (fingers.size === 1) {
        const { shapes, past, future, selected, tool } = useStore.getState()
        const anchors = pen && pen.map((n) => [...n]), points = [...poly]
        snapshot = () => { pen = anchors; poly = points; useStore.setState({ shapes, past, future, selected, tool }) }
        down(e)
      } else if (!pinching) {
        pinching = true; drag = null; guides = []
        snapshot?.()
        draw()
      }
    }
    const touchMove = (e: PointerEvent) => {
      if (!fingers.has(e.pointerId)) return move(e)
      if (!pinching) { fingers.set(e.pointerId, local(e)); return move(e) }
      if (fingers.size < 2) return
      const old = gesture()
      fingers.set(e.pointerId, local(e))
      const now = gesture()
      pan(now.mid.x - old.mid.x, now.mid.y - old.mid.y)
      if (old.gap > 0) zoomAt(now.mid, now.gap / old.gap)
    }
    const touchUp = (e: PointerEvent) => {
      const was = pinching
      fingers.delete(e.pointerId)
      if (!fingers.size) pinching = false
      if (!was) up()
    }
    const noGesture = (e: Event) => e.preventDefault()

    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (!e.ctrlKey && !e.metaKey) return pan(-e.deltaX, -e.deltaY)
      zoomAt(local(e), Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.005))
    }

    const typing = (e: Event) => (e.target as HTMLElement).matches('input, textarea') || !!(e.target as HTMLElement).closest('dialog')
    const keydown = (e: KeyboardEvent) => {
      if (typing(e)) return
      const st = useStore.getState()
      if (e.code === 'Space') { e.preventDefault(); space = true; canvas.style.cursor = 'grab'; return }
      const key = e.key.toLowerCase()
      if (drag) return
      // + and - zoom, with or without Ctrl/Cmd
      if (['+', '=', '-', '_'].includes(e.key)) { e.preventDefault(); zoomStep(e.key === '+' || e.key === '=' ? 1.25 : 0.8); return }
      if (pen) {
        if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); finishPen(false); return }
        if (e.key === 'Backspace' || e.key === 'Delete' || ((e.ctrlKey || e.metaKey) && key === 'z')) {
          e.preventDefault(); pen.pop(); if (!pen.length) pen = null; draw(); return
        }
      }
      if (st.tool === 'direct') {
        if (e.key === 'Escape' || e.key === 'Enter') { active = -1; st.setTool('select'); return }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          const one = single(), v = one && toNodes(one)
          e.preventDefault()
          // never removes the whole shape
          if (one && v && active >= 0 && v.nodes.length > 2) {
            const nodes = v.nodes.filter((_, i) => i !== active)
            active = -1
            st.edit((all) => all.map((s) => s.id === one.id ? { ...s, ...fitNodes(nodes, v.closed) } : s))
          }
          return
        }
      }
      if (poly.length && e.key === 'Enter') { e.preventDefault(); closePoly(); return }
      if (poly.length && e.key === 'Escape') { poly = []; draw(); return }
      const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
      if (arrow && st.selected.length) {
        e.preventDefault()
        const n = e.shiftKey ? 10 : 1, moving = withKids(st.shapes, st.selected)
        st.edit((all) => all.map((s) => moving.includes(s.id) ? { ...s, x: s.x + arrow[0] * n, y: s.y + arrow[1] * n } : s), 'nudge' + st.selected)
        return
      }
      if (e.ctrlKey || e.metaKey) {
        if (key === 'c' && st.selected.length) {
          e.preventDefault()
          const ids = withKids(st.shapes, st.selected)
          clipboard = st.shapes.filter((s) => ids.includes(s.id))
        }
        if (key === 'v' && clipboard.length) {
          e.preventDefault()
          const added = copies(clipboard, 20)
          st.edit((all) => [...all, ...added])
          st.select(added.map((s) => s.id))
          clipboard = added
        }
        if (key === 'd' && st.selected.length) {
          e.preventDefault()
          // in place; frames go alongside so the two don't fight over contents
          const offset = st.shapes.some((s) => s.type === 'frame' && st.selected.includes(s.id)) ? 1 : 0
          const added = copies(st.shapes.filter((s) => withKids(st.shapes, st.selected).includes(s.id)), offset)
          st.edit((all) => [...all, ...added])
          st.select(added.map((s) => s.id))
        }
        if (key === 'g') {
          e.preventDefault()
          const group = e.shiftKey ? undefined : crypto.randomUUID()
          if (e.shiftKey || st.selected.length > 1) st.edit((all) => all.map((s) => st.selected.includes(s.id) ? { ...s, group } : s))
        }
        if (key === 'z' || key === 'y') { e.preventDefault(); key === 'y' || e.shiftKey ? st.redo() : st.undo() }
        if (key === 'a') { e.preventDefault(); st.select(st.shapes.filter((i) => !i.hidden && !i.locked).map((i) => i.id)) }
        return
      }
      if (e.altKey) return
      const tool = ({ v: 'select', r: 'rectangle', o: 'ellipse', p: 'pen', b: 'pencil', a: 'direct', t: 'text', f: 'frame', l: 'facet' } as const)[e.key.toLowerCase() as 'v']
      if (tool) st.setTool(tool)
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected.length) {
        const gone = withKids(st.shapes, st.selected)
        st.edit((all) => all.filter((i) => !gone.includes(i.id)))
        st.select([])
      }
    }
    const keyup = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e)) return
      e.preventDefault(); space = false; canvas.style.cursor = cursorFor(useStore.getState().tool)
    }
    const release = () => { space = false; canvas.style.cursor = cursorFor(useStore.getState().tool) }

    const fit = () => {
      const [, w, h] = sizes[useBoard.getState().size]
      const { width, height } = view.viewSize
      const side = width > 900 ? 500 : 32
      view.zoom = Math.max(0.05, Math.min((width - side) / w, (height - 180) / h))
      view.center = new paper.Point(w / 2, h / 2)
    }
    let fitted = false
    const reveal = () => {
      if (window.innerWidth >= 768) return
      const { shapes, selected } = useStore.getState()
      const picked = shapes.filter((s) => selected.includes(s.id)).map(boundsOf)
      const [, w, h] = sizes[useBoard.getState().size]
      const area = picked.length ? picked.reduce((a, b) => a.unite(b)) : new paper.Rectangle(0, 0, w, h)
      const { width, height } = view.viewSize, top = 90, bottom = height * 0.6
      view.zoom = Math.max(0.05, Math.min(2, (width - 48) / Math.max(area.width, 1), (bottom - top - 24) / Math.max(area.height, 1)))
      view.center = area.center.add(new paper.Point(0, (height / 2 - (top + bottom) / 2) / view.zoom))
      draw()
    }
    window.addEventListener('canvas-reveal', reveal)
    const unsubscribeBoard = useBoard.subscribe((now, old) => { if (now.size !== old.size) fit(); draw() })

    const dblclick = (e: MouseEvent) => {
      const st = useStore.getState()
      if (st.tool !== 'select') return
      const s = hit(view.viewToProject(local(e)), st.shapes)
      if (s && toNodes(s)) { active = -1; st.select([s.id]); st.setTool('direct') }
    }
    canvas.addEventListener('dblclick', dblclick)
    canvas.addEventListener('gesturestart', noGesture)
    window.addEventListener('canvas-zoom', onZoom)
    const dragover = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => {
      e.preventDefault()
      const at = view.viewToProject(local(e))
      Array.from(e.dataTransfer?.files ?? []).filter((f) => /^image\/(png|jpeg|svg\+xml)$/.test(f.type)).forEach((file, i) => {
        const reader = new FileReader()
        reader.onload = () => {
          const img = new Image()
          img.onload = () => {
            const w = img.width || 300, h = img.height || 300, k = Math.min(1, 600 / Math.max(w, h))
            const key = crypto.randomUUID()
            images.set(key, img)
            const shape: Shape = { ...makeShape('image', new paper.Point(at.x - w * k / 2 + i * 20, at.y - h * k / 2 + i * 20)), name: file.name, width: w * k, height: h * k, image: key, fill: null }
            const st = useStore.getState()
            st.edit((all) => [...all, shape])
            st.select([shape.id])
            st.setTool('select')
          }
          img.onerror = () => alert(`Could not read ${file.name}.`)
          img.src = reader.result as string
        }
        reader.readAsDataURL(file)
      })
    }
    canvas.addEventListener('dragover', dragover)
    canvas.addEventListener('drop', drop)

    const resize = new ResizeObserver(() => {
      view.viewSize = new paper.Size(el.clientWidth, el.clientHeight)
      if (!fitted) { fit(); fitted = true }
      draw()
    })
    resize.observe(el)
    const unsubscribe = useStore.subscribe(draw)
    const unsubscribeFx = useFx.subscribe(draw)
    canvas.addEventListener('pointerdown', touchDown)
    canvas.addEventListener('pointermove', touchMove)
    canvas.addEventListener('pointerup', touchUp)
    canvas.addEventListener('pointercancel', touchUp)
    canvas.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', release)
    return () => {
      resize.disconnect(); unsubscribeBoard(); unsubscribe(); unsubscribeFx(); cancelAnimationFrame(frame)
      canvas.removeEventListener('dblclick', dblclick)
      canvas.removeEventListener('gesturestart', noGesture)
      window.removeEventListener('canvas-zoom', onZoom)
      window.removeEventListener('canvas-reveal', reveal)
      canvas.removeEventListener('dragover', dragover)
      canvas.removeEventListener('drop', drop)
      canvas.removeEventListener('pointerdown', touchDown)
      canvas.removeEventListener('pointermove', touchMove)
      canvas.removeEventListener('pointerup', touchUp)
      canvas.removeEventListener('pointercancel', touchUp)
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
