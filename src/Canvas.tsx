import { useEffect, useRef } from 'react'
import paper from 'paper'
import { useStore, Shape, Point } from './store'
import { facetShape } from './facet'
import { makeItem, boundsOf, shapeMatrix, images, owners, render, withKids, hasAura, compoundItem } from './geometry'
import { compounds } from './compound'
import { snapMove, snapPoint as snapXY, snapScale, measure, union, type Box as Bounds, type Guide, type Scene, type Constraint } from './snapping'
import { drawGuides, drawMeasures } from './guides'
import { N, pathOf, fit as fitNodes, constrain, overlay, kindOf, dragHandle, bend, CORNER, SMOOTH, SYMMETRIC, AUTO } from './pen'
import { limit, type Sub } from './corners'
import { toSubs, locate, flat, unflat, rewrite, convertNodes, relaxAll, deleteNodes, insertBetween, addNodeAt, nearestCurve, breakAt, closeCurves, smoothCurves, canCorner, cornersOf, setCorners } from './vector'
import { useCorners } from './studio/corners'
import { applyFx, useFx } from './fx'
import { useBoard, useView } from './board'
import { paths } from './icons'
import { useGradient, canGradient, hasGradient, newGradient, lineOf, toWorld, fromWorld, offsetAt, setStop, addStop, removeStop, rebase, type StopKey } from './gradient'
import { drawGizmo, gizmoPoints, stopHit, lineHit } from './gizmo'
import { useHud } from './hud'

let count = 0
let clipboard: Shape[] = []
const names = { rectangle: 'Rectangle', ellipse: 'Ellipse', pen: 'Path', text: 'Text', facet: 'Low-poly', path: 'Path', frame: 'Frame', image: 'Image' }

function makeShape(type: Shape['type'], p: Point): Shape {
  return {
    id: crypto.randomUUID(), type, name: `${names[type]} ${++count}`,
    x: p.x, y: p.y, width: 0, height: 0, rotation: 0,
    fill: type === 'frame' ? '#ffffff' : type === 'text' ? '#8e8e93' : '#b9bbc2',
    stroke: null, strokeWidth: 0
  }
}

function hit(p: paper.Point, shapes: Shape[]) {
  const own = owners(shapes), back = [...shapes].reverse()
  return [...back.filter((s) => s.type !== 'frame'), ...back.filter((s) => s.type === 'frame')].find((s) => {
    const f = own.get(s.id)
    if (s.hidden || s.locked || (f && !new paper.Rectangle(f.x, f.y, f.width, f.height).contains(p))) return false
    if (s.iso || s.extrude) return boundsOf(s).contains(p)
    const c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2)
    const q = shapeMatrix(s).inverted().transform(p)
    const pad = 4 / paper.view.zoom
    return Math.abs(q.x - c.x) <= s.width / 2 + pad && Math.abs(q.y - c.y) <= s.height / 2 + pad
  })
}

const spin = (x: number, y: number, a: number) => new paper.Point(x, y).rotate(a, new paper.Point(0, 0))
const origin = () => new paper.Point(0, 0)
// a box-relative offset after the shape's shear and rotation
const lean = (s: Shape, x: number, y: number) => spin(x - y * Math.tan((s.shear ?? 0) * Math.PI / 180), y, s.rotation)
const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]]

// Handles for one flat shape. Kinds 0-3 are corners.
function handles(s: Shape) {
  if (s.iso) return []
  const z = paper.view.zoom, c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2)
  const at = (x: number, y: number) => c.add(lean(s, x, y))
  const list: { kind: number | 'rotate' | 'radius'; point: paper.Point }[] =
    signs.map(([x, y], i) => ({ kind: i, point: at(x * s.width / 2, y * s.height / 2) }))
  if (s.type !== 'frame') list.push({ kind: 'rotate', point: c.add(spin(0, -s.height / 2 - 24 / z, s.rotation)) })
  if (s.type === 'rectangle' && !s.facet && Math.min(s.width, s.height) * z > 40) {
    const d = Math.max(Math.min(s.radius ?? 0, s.width / 2, s.height / 2), 14 / z)
    list.push({ kind: 'radius', point: at(d - s.width / 2, d - s.height / 2) })
  }
  return list
}

// Where each aura orb sits on screen, following the shape's rotation and isometric plane
function orbPoints(s: Shape) {
  if (!hasAura(s)) return []
  return s.aura!.orbs.map((o) => shapeMatrix(s).transform(new paper.Point(s.x + o.x * s.width, s.y + o.y * s.height)))
}

function dragOrb(o: Shape, index: number, p: paper.Point): Partial<Shape> {
  const q = shapeMatrix(o).inverted().transform(p)
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  return { aura: { ...o.aura!, orbs: o.aura!.orbs.map((orb, i) => i === index ? { ...orb, x: clamp((q.x - o.x) / (o.width || 1)), y: clamp((q.y - o.y) / (o.height || 1)) } : orb) } }
}

function reshape(o: Shape, kind: number | 'rotate' | 'radius', start: paper.Point, p: paper.Point, shift: boolean): Partial<Shape> {
  const c = new paper.Point(o.x + o.width / 2, o.y + o.height / 2)
  if (kind === 'rotate') {
    const a = p.subtract(c).angle + 90
    return { rotation: shift ? Math.round(a / 15) * 15 : a }
  }
  const local = (q: paper.Point) => {
    const v = q.subtract(c).rotate(-o.rotation, origin())
    return new paper.Point(v.x + v.y * Math.tan((o.shear ?? 0) * Math.PI / 180), v.y)
  }
  if (kind === 'radius') {
    const a = local(start), b = local(p)
    const r = (o.radius ?? 0) + (b.x - a.x + b.y - a.y) / 2
    return { radius: Math.max(0, Math.min(r, o.width / 2, o.height / 2)) }
  }
  const [sx, sy] = signs[kind]
  const anchor = c.add(lean(o, -sx * o.width / 2, -sy * o.height / 2))
  const u = p.subtract(anchor).rotate(-o.rotation, origin())
  const v = new paper.Point(u.x + u.y * Math.tan((o.shear ?? 0) * Math.PI / 180), u.y)
  let width = Math.max(1, v.x * sx), height = Math.max(1, v.y * sy)
  if (shift && o.width && o.height) {
    const k = Math.max(width / o.width, height / o.height)
    width = o.width * k; height = o.height * k
  }
  const mid = anchor.add(lean(o, sx * width / 2, sy * height / 2))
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
    paper.project?.remove() // left over from an earlier visit to the studio
    paper.setup(canvas)
    const view = paper.view
    let space = false
    // shapes are immutable, so their measured bounds can be reused
    const bounds = new WeakMap<Shape, paper.Rectangle>()
    const boxOf = (s: Shape) => bounds.get(s) ?? bounds.set(s, boundsOf(s)).get(s)!
    let memo = { base: '', all: [] as Shape[] }
    const parse = (base: string): Shape[] => (memo.base === base ? memo : (memo = { base, all: JSON.parse(base) })).all
    type Box = paper.Rectangle
    let drag:
      | { mode: 'pan'; x: number; y: number }
      | { mode: 'orb'; index: number; orig: Shape; before: string }
      | { mode: 'stop'; id: string; key: StopKey; before: string; start: paper.Point; moved: boolean }
      | { mode: 'ramp'; id: string; before: string; start: paper.Point; moved: boolean }
      | { mode: 'move'; id: string; before: string; base: string; alt: boolean; start: paper.Point; box: Box; moved: boolean; toggle?: string; scene?: Scene }
      | { mode: 'gizmo'; kind: number | 'rotate' | 'radius'; orig: Shape; before: string; start: paper.Point }
      | { mode: 'marquee'; start: paper.Point; end: paper.Point; base: string[] }
      | { mode: 'draw'; id: string; before: string; start: paper.Point; trail: paper.Point[] }
      | { mode: 'anchor'; index: number; closing: boolean }
      | { mode: 'node'; id: string; index: number; part: 0 | 2 | 4; orig: Sub[]; shape: Shape; before: string; start: paper.Point; changed: boolean; keep: number[] }
      | { mode: 'segment'; id: string; sub: number; index: number; time: number; orig: Sub[]; shape: Shape; before: string; start: paper.Point; changed: boolean }
      | { mode: 'corner'; orig: Shape; targets: number[]; radius: number; axis: paper.Point; factor: number; before: string; start: paper.Point; moved: boolean }
      | { mode: 'nodebox'; id: string; nodes: N[]; start: paper.Point; end: paper.Point; base: number[]; had: boolean; moved: boolean }
      | null = null
    let pen: N[] | null = null, picked = new Set<number>(), pickedFor = ''
    let inserted = 0
    let guides: Guide[] = []
    let measuring = false // Alt held: show distances to the hovered object
    let pointer: { clientX: number; clientY: number } | null = null

    // Everything visible that can be snapped to, apart from what is being dragged
    const targets = (skip: string[]): Bounds[] => {
      const { shapes } = useStore.getState(), own = owners(shapes)
      const shown = shapes.filter((s) => !s.hidden && !own.get(s.id)?.hidden)
      const merged = [...compounds(shown).values()].filter((m) => m.length > 1)
      const inside = new Set(merged.flat().map((s) => s.id))
      const whole = merged.filter((m) => !m.some((s) => skip.includes(s.id))).map((m) => {
        const item = compoundItem(m), b = item.bounds.clone()
        item.remove()
        return b
      })
      return [...shown.filter((s) => !skip.includes(s.id) && !inside.has(s.id)).map(boxOf), ...whole]
    }
    const scene = (skip: string[]): Scene => {
      const { w, h } = useBoard.getState()
      return { board: { left: 0, top: 0, right: w, bottom: h }, others: targets(skip), threshold: 6 / view.zoom, pixel: useStore.getState().snap }
    }
    // Alt switches every kind of snapping off
    const snapPoint = (p: paper.Point, skip: string[], off = false) => {
      if (off) return p
      const found = snapXY(p.x, p.y, scene(skip))
      guides = found.guides
      return new paper.Point(found.x, found.y)
    }

    // Corner resizing with snapping. Returns where the dragged corner should go.
    const snapCorner = (o: Shape, kind: number, start: paper.Point, p: paper.Point, proportional: boolean, off: boolean) => {
      const c = new paper.Point(o.x + o.width / 2, o.y + o.height / 2), [sx, sy] = signs[kind]
      const corner = c.add(lean(o, sx * o.width / 2, sy * o.height / 2))
      const q = p.add(corner.subtract(start)) // keep the grab offset, so the corner never jumps
      if (off) return q
      const anchor = c.add(lean(o, -sx * o.width / 2, -sy * o.height / 2)), v = corner.subtract(anchor)
      const k = q.subtract(anchor).dot(v) / v.dot(v)
      if (!proportional || !Number.isFinite(k)) return snapPoint(q, [o.id])
      const found = snapScale(anchor, v, k, scene([o.id]))
      guides = found.guides
      return new paper.Point(found.x, found.y)
    }

    // Rotation settles on multiples of 45 degrees when the handle is within reach
    const snapTurn = (o: Shape, rotation: number, off: boolean) => {
      const reach = o.height / 2 + 24 / view.zoom
      const near = Math.round(rotation / 45) * 45
      const limit = Math.min(4, Math.atan2(6 / view.zoom, reach) * 180 / Math.PI)
      if (off || Math.abs(rotation - near) > limit) return rotation
      guides = [{ kind: 'angle', x: o.x + o.width / 2, y: o.y + o.height / 2, angle: near, length: reach }]
      return near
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

    // The shape whose gradient can be edited on canvas right now
    const ramp = () => {
      const s = single(), tool = useStore.getState().tool
      return s && !s.locked && (tool === 'select' || tool === 'gradient') && hasGradient(s) ? s : undefined
    }
    const patch = (id: string, change: Partial<Shape>) => {
      const st = useStore.getState()
      st.live(st.shapes.map((s) => s.id === id ? { ...s, ...change } : s))
    }
    // Shift turns the line in 15 degree steps around its fixed end
    const snapAngle = (from: paper.Point, p: paper.Point, shift: boolean) => {
      if (!shift) return p
      const v = p.subtract(from)
      return from.add(new paper.Point({ length: v.length, angle: Math.round(v.angle / 15) * 15 }))
    }
    // Where each corner's dot sits, in canvas space
    const cornerDots = (s: Shape) => {
      const found = canCorner(s) && !s.locked ? cornersOf(s) : null
      if (!found) return null
      const m = shapeMatrix(s), px = 1 / view.zoom
      return {
        ...found,
        dots: found.list.map((c) => {
          const depth = c.type === 0 ? c.r / Math.sin(c.angle / 2) : c.r
          const at = m.transform(c.at), dot = m.transform(c.at.add(c.bisector.multiply(Math.max(14 * px, depth))))
          // a dot and its radius stop where the corner can grow no further
          const { s: k, i } = locate(found.subs, c.index)
          const full = c.r > 0 && !!limit(found.subs[k], new Map([[i, { r: c.r + 1, type: c.type }]])).get(i)?.full
          return { ...c, vertex: at, dot, full }
        })
      }
    }
    const drawCorners = (s: Shape) => {
      const found = cornerDots(s)
      if (!found) return
      const px = 1 / view.zoom
      ui.activate()
      for (const sub of found.subs) {
        const path = pathOf(sub.nodes, sub.closed)
        path.transform(shapeMatrix(s))
        path.strokeColor = new paper.Color('#3B82F6')
        path.strokeWidth = px
        path.dashArray = [4 * px, 3 * px]
      }
      for (const c of found.dots) {
        const colour = new paper.Color(c.full ? '#ef4444' : '#3B82F6'), on = picked.has(c.index)
        const stem = new paper.Path.Line(c.vertex, c.dot)
        stem.strokeColor = colour
        stem.strokeWidth = px
        const dot = new paper.Path.Circle(c.dot, 4.5 * px)
        dot.fillColor = on ? colour : new paper.Color('#fff')
        dot.strokeColor = colour
        dot.strokeWidth = 2 * px
      }
      artLayer.activate()
    }

    // Handles live on their own layer, which export and effects never read
    const artLayer = paper.project.activeLayer
    const ui = new paper.Layer()
    artLayer.activate()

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

    // pointer events can outpace the screen: repaint at most once per frame
    let paintFrame = 0
    const draw = () => { paintFrame ||= requestAnimationFrame(paint) }
    const paint = () => {
      paintFrame = 0
      if (useStore.getState().tool !== 'facet') poly = []
      const { shapes, selected } = useStore.getState()
      artLayer.activate()
      artLayer.removeChildren()
      ui.removeChildren()
      const art = render(shapes)
      const only = selected.length === 1 ? selected[0] : ''
      if (useGradient.getState().id !== only) useGradient.setState({ id: only, stop: null })
      if (useHud.getState().zoom !== view.zoom) useHud.setState({ zoom: view.zoom })
      const printing = useFx.getState().mode !== 'off'
      post.style.display = printing ? '' : 'none'
      if (printing) {
        view.update() // render artwork alone, before selection handles and guides exist
        source.width = canvas.width; source.height = canvas.height
        if (source.width && source.height) sourceCtx.drawImage(canvas, 0, 0)
        art.forEach((item) => { item.visible = false })
        frame ||= requestAnimationFrame(filter)
      }
      const accent = new paper.Color('#3B82F6')
      const line = 1.5 / view.zoom
      const tool = useStore.getState().tool
      if (!space) canvas.style.cursor = cursorFor(tool)
      if (tool !== 'pen' && pen) { const nodes = pen; pen = null; queueMicrotask(() => commitPen(nodes, false)) }
      const editing = (tool === 'node' || tool === 'corner') && selected.length === 1 ? shapes.find((s) => s.id === selected[0] && !s.hidden) : undefined
      const key = editing ? `${tool} ${editing.id}` : ''
      if (key !== pickedFor) { picked = new Set(); pickedFor = key }
      const subs = editing && tool === 'node' ? toSubs(editing) : null
      if (subs) {
        const total = flat(subs).length
        picked = new Set([...picked].filter((i) => i < total))
        ui.activate()
        let first = 0
        for (const sub of subs) { overlay(sub.nodes, sub.closed, picked, view.zoom, first); first += sub.nodes.length }
        artLayer.activate()
      }
      if (editing && tool === 'corner') drawCorners(editing)
      const shared = tool === 'corner' ? [...picked] : []
      if (shared.join() !== useCorners.getState().picked.join()) useCorners.setState({ picked: shared })
      if (pen) {
        const snapped = cursor && nearStart(cursor)
        if (cursor && drag?.mode !== 'anchor') {
          const next = snapped ? pen[0] : [cursor.x, cursor.y, 0, 0, 0, 0]
          const preview = pathOf([pen[pen.length - 1], next])
          preview.strokeColor = new paper.Color('#2563eb')
          preview.strokeWidth = 1 / view.zoom
        }
        overlay(pen, false, new Set([pen.length - 1]), view.zoom)
        if (snapped) {
          const ring = new paper.Path.Circle(new paper.Point(pen[0][0], pen[0][1]), 9 / view.zoom)
          ring.strokeColor = new paper.Color('#2563eb')
          ring.strokeWidth = 1 / view.zoom
          new paper.PointText({ point: cursor!.add(new paper.Point(12, 18).divide(view.zoom)), content: 'O', fontSize: 13 / view.zoom, fontWeight: 'bold', fillColor: new paper.Color('#3B82F6') })
        }
      }
      const chosen = tool === 'node' || tool === 'corner' || pen ? [] : shapes.filter((s) => selected.includes(s.id) && !s.hidden)
      chosen.forEach((s) => {
        const box = new paper.Rectangle(s.x, s.y, s.width, s.height)
        const outline = new paper.Path.Rectangle(box)
        outline.strokeColor = accent
        outline.strokeWidth = line
        outline.transform(shapeMatrix(s))
        if (chosen.length === 1 && tool !== 'gradient') handles(s).forEach((h) => {
          const dot = new paper.Path.Circle(h.point, 5 / view.zoom)
          dot.fillColor = new paper.Color(h.kind === 'radius' ? '#ffb000' : '#fff')
          dot.strokeColor = accent
          dot.strokeWidth = line
        })
        // drawn on the editing canvas only, so exports never include them
        if (chosen.length === 1 && tool === 'select' && !s.locked) orbPoints(s).forEach((point, i) => {
          const edge = new paper.Path.Circle(point, 8.5 / view.zoom)
          edge.strokeColor = new paper.Color(0, 0, 0, 0.35)
          edge.strokeWidth = 1 / view.zoom
          const dot = new paper.Path.Circle(point, 7 / view.zoom)
          dot.fillColor = new paper.Color(s.aura!.orbs[i].color)
          dot.strokeColor = new paper.Color('#fff')
          dot.strokeWidth = 2 / view.zoom
        })
      })
      if (drag?.mode === 'marquee' || drag?.mode === 'nodebox') {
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
      ui.activate()
      drawGuides(guides)
      if (measuring && !drag && tool === 'select' && pointer && selected.length) {
        const at = view.viewToProject(local(pointer)), over = hit(at, shapes)
        if (over && !selected.includes(over.id)) {
          const group = over.compound ? compounds(shapes.filter((s) => !s.hidden)).get(over.group!) : undefined
          const item = group && group.length > 1 ? compoundItem(group) : null
          const to = item ? item.bounds.clone() : boxOf(over)
          item?.remove()
          const from = union(shapes.filter((s) => selected.includes(s.id) && !s.hidden).map(boxOf))
          ui.activate()
          drawMeasures(measure(from, to))
        }
      }
      artLayer.activate()
      const g = ramp()
      if (g) {
        ui.activate()
        drawGizmo(g, useGradient.getState().stop)
        artLayer.activate()
      }
      // white artboard, kept outside Paper so effects and SVG export skip it
      const { w, h, grid } = useBoard.getState()
      const corner = view.projectToView(new paper.Point(0, 0)), step = 40 * view.zoom
      Object.assign(sheet.current!.style, {
        left: `${corner.x}px`, top: `${corner.y}px`, width: `${w * view.zoom}px`, height: `${h * view.zoom}px`,
        backgroundSize: `${step}px ${step}px`,
        backgroundImage: grid ? 'linear-gradient(to right, #0000001a 1px, transparent 1px), linear-gradient(to bottom, #0000001a 1px, transparent 1px)' : 'none'
      })
    }

    const local = (e: { clientX: number; clientY: number }) => {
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
        const q = snapPoint(p, [], e.altKey)
        guides = []
        if (!poly.length || q.getDistance(poly[poly.length - 1]) * view.zoom > 3) poly.push(q)
        draw()
        return
      }
      if (st.tool === 'pen') {
        if (nearStart(p)) { drag = { mode: 'anchor', index: 0, closing: true }; return }
        let q = aim(p, e.shiftKey)
        if (!e.shiftKey) { q = snapPoint(q, [], e.altKey); guides = [] }
        if (!pen) { pen = []; st.select([]) }
        pen.push([q.x, q.y, 0, 0, 0, 0])
        drag = { mode: 'anchor', index: pen.length - 1, closing: false }
        draw()
        return
      }
      if (st.tool === 'node') {
        const one = single(), subs = one && !one.locked && toSubs(one)
        if (one && subs) {
          const reach = e.pointerType === 'touch' ? 22 : 9, nodes = flat(subs), before = JSON.stringify(st.shapes)
          // the closest anchor or visible handle wins, with a little preference for anchors
          const found = nodes.flatMap((n, i) => ([[0, n[0], n[1]], [2, n[0] + n[2], n[1] + n[3]], [4, n[0] + n[4], n[1] + n[5]]] as [0 | 2 | 4, number, number][])
            .filter(([part]) => !part || (picked.has(i) && (n[part] || n[part + 1])))
            .map(([part, x, y]) => ({ i, part, d: p.getDistance(new paper.Point(x, y)) * view.zoom - (part ? 0 : 3) })))
            .filter((c) => c.d < reach).sort((x, y) => x.d - y.d)[0]
          if (found) {
            if (!found.part) {
              if (e.ctrlKey || e.metaKey) { toggleKind(found.i); return }
              if (e.shiftKey) {
                picked = new Set(picked)
                if (picked.has(found.i)) { picked.delete(found.i); draw(); return }
                picked.add(found.i)
              } else if (!picked.has(found.i)) picked = new Set([found.i])
            }
            drag = { mode: 'node', id: one.id, index: found.i, part: found.part, orig: subs, shape: one, before, start: p, changed: false, keep: [...picked] }
            draw()
            return
          }
          // a curve: drag to bend it
          const curve = nearestCurve(subs, p)
          if (curve && curve.distance * view.zoom < reach - 2) {
            drag = { mode: 'segment', id: one.id, sub: curve.sub, index: curve.index, time: curve.time, orig: subs, shape: one, before, start: p, changed: false }
            return
          }
          const other = hit(p, st.shapes)
          if (other && other.id !== one.id) { st.select([other.id]); return }
          drag = { mode: 'nodebox', id: one.id, nodes, start: p, end: p, base: e.shiftKey ? [...picked] : [], had: picked.size > 0, moved: false }
          if (!e.shiftKey) { picked = new Set(); draw() }
          return
        }
        const s = hit(p, st.shapes)
        st.select(s ? [s.id] : [])
        return
      }
      if (st.tool === 'corner') {
        const one = single(), found = one && cornerDots(one)
        if (one && found) {
          const reach = e.pointerType === 'touch' ? 22 : 9
          const c = found.dots.map((c) => ({ c, d: Math.min(c.dot.getDistance(p), c.vertex.getDistance(p)) * view.zoom }))
            .filter((x) => x.d < reach).sort((x, y) => x.d - y.d)[0]?.c
          if (c) {
            if (e.shiftKey) {
              picked = new Set(picked)
              if (picked.has(c.index)) { picked.delete(c.index); draw(); return }
              picked.add(c.index)
            } else if (!picked.has(c.index)) picked = new Set([c.index])
            drag = { mode: 'corner', orig: one, targets: [...picked], radius: c.r, axis: c.bisector, factor: c.type === 0 ? Math.sin(c.angle / 2) : 1, before: JSON.stringify(st.shapes), start: shapeMatrix(one).inverted().transform(p), moved: false }
            draw()
            return
          }
        }
        const other = hit(p, st.shapes)
        if (other && other.id !== one?.id) { st.select([other.id]); return }
        if (one && found) {
          // marquee over the corners
          const nodes: N[] = []
          for (let i = 0; i < flat(found.subs).length; i++) nodes.push([NaN, NaN])
          found.dots.forEach((c) => { nodes[c.index] = [c.vertex.x, c.vertex.y] })
          drag = { mode: 'nodebox', id: one.id, nodes, start: p, end: p, base: e.shiftKey ? [...picked] : [], had: picked.size > 0, moved: false }
          if (!e.shiftKey) { picked = new Set(); draw() }
          return
        }
        st.select(other ? [other.id] : [])
        return
      }
      const g = ramp()
      if (g) {
        const key = stopHit(g, p, useGradient.getState().stop, e.pointerType === 'touch' ? 22 : 10)
        if (key !== null) {
          useGradient.setState({ id: g.id, stop: key })
          drag = { mode: 'stop', id: g.id, key, before: JSON.stringify(st.shapes), start: p, moved: false }
          draw()
          return
        }
      }
      if (st.tool === 'gradient') {
        // pressing on the line keeps the selection, so double-click can add a stop there
        if (g && lineHit(g, p, 8) !== null) return
        const s = hit(p, st.shapes)
        st.select(s ? [s.id] : [])
        if (s && canGradient(s)) drag = { mode: 'ramp', id: s.id, before: JSON.stringify(st.shapes), start: p, moved: false }
        return
      }
      if (st.tool === 'select') {
        const one = st.selected.length === 1 ? st.shapes.find((i) => i.id === st.selected[0] && !i.hidden) : undefined
        const orb = one && !one.locked ? orbPoints(one).findIndex((q) => q.getDistance(p) * view.zoom < (e.pointerType === 'touch' ? 18 : 9)) : -1
        if (one && orb >= 0) { drag = { mode: 'orb', index: orb, orig: one, before: JSON.stringify(st.shapes) }; return }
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
        const toggle = e.shiftKey && ids.includes(s.id) ? s.id : undefined
        if (e.shiftKey) ids = toggle ? ids : [...ids, ...withGroups(st.shapes, [s.id])]
        else if (!ids.includes(s.id)) ids = withGroups(st.shapes, [s.id])
        st.select(ids)
        if (!ids.includes(s.id)) return
        const box = st.shapes.filter((i) => ids.includes(i.id)).map(boundsOf).reduce((a, b) => a.unite(b))
        drag = { mode: 'move', id: s.id, before: JSON.stringify(st.shapes), base: JSON.stringify(st.shapes), alt: e.altKey, start: p, box, moved: false, toggle }
        return
      }
      const before = JSON.stringify(st.shapes)
      if (st.tool !== 'pencil') p = snapPoint(p, [], e.altKey)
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
      const at = view.viewToProject(local(e))
      useHud.setState({ x: at.x, y: at.y })
      pointer = { clientX: e.clientX, clientY: e.clientY }
      if (!drag && (e.altKey || measuring)) { measuring = e.altKey; draw() }
      if (!drag && !space) {
        const g = ramp()
        if (g) canvas.style.cursor = stopHit(g, at, useGradient.getState().stop, 10) !== null ? 'pointer'
          : lineHit(g, at, 6) !== null ? 'copy' : cursorFor(useStore.getState().tool)
      }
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
      if (drag.mode === 'stop' || drag.mode === 'ramp') {
        if (!drag.moved && p.getDistance(drag.start) * view.zoom < 3) return
        drag.moved = true
        const id = drag.id, s = st.shapes.find((i) => i.id === id)
        if (!s) return
        if (drag.mode === 'ramp') {
          const gradient = newGradient(s, s.gradient?.radial)
          const base = { ...s, fill: s.fill ?? '#8e8e93', gradient }
          patch(id, { fill: base.fill, gradient: { ...gradient, from: fromWorld(base, drag.start), end: fromWorld(base, snapAngle(drag.start, p, e.shiftKey)) } })
        } else if (typeof drag.key === 'number') patch(id, setStop(s, drag.key, { at: offsetAt(s, p) }))
        else {
          const line = lineOf(s), moving = drag.key === 'from' ? 'from' : 'end'
          const fixed = toWorld(s, line[moving === 'from' ? 'end' : 'from'])
          patch(id, { gradient: { ...s.gradient!, ...line, [moving]: fromWorld(s, snapAngle(fixed, p, e.shiftKey)) } })
        }
        return
      }
      if (drag.mode === 'node') {
        const { id, index, part, orig, shape, start, keep } = drag
        if (!drag.changed && p.getDistance(start) * view.zoom < 3) return
        drag.changed = true
        const nodes = flat(orig).map((n) => [...n])
        if (!part) {
          let d = p.subtract(start)
          if (e.shiftKey) d = constrain(d)
          for (const i of keep.includes(index) ? keep : [index]) { nodes[i][0] += d.x; nodes[i][1] += d.y }
        } else {
          let v = p.subtract(new paper.Point(nodes[index][0], nodes[index][1]))
          if (e.shiftKey) v = constrain(v)
          dragHandle(nodes[index], part, v, e.altKey)
        }
        const next = rewrite(shape, relaxAll(unflat(orig, nodes)))
        st.live(st.shapes.map((s) => s.id === id ? next : s))
        return
      }
      if (drag.mode === 'segment') {
        const { id, sub, index, time, orig, shape, start } = drag
        if (!drag.changed && p.getDistance(start) * view.zoom < 3) return
        drag.changed = true
        const next = rewrite(shape, orig.map((x, k) => k === sub ? { closed: x.closed, nodes: bend(x.nodes, x.closed, index, time, p.subtract(start)) } : x))
        st.live(st.shapes.map((s) => s.id === id ? next : s))
        return
      }
      if (drag.mode === 'corner') {
        const { orig, targets, radius, axis, factor, start } = drag
        const delta = shapeMatrix(orig).inverted().transform(p).subtract(start)
        if (!drag.moved && delta.length * view.zoom < 3) return
        drag.moved = true
        const next = setCorners(orig, targets, { r: Math.max(0, radius + delta.dot(axis) * factor) }).shape
        st.live(st.shapes.map((s) => s.id === orig.id ? next : s))
        return
      }
      if (drag.mode === 'nodebox') {
        drag.end = p; drag.moved = true
        const area = new paper.Rectangle(drag.start, p)
        picked = new Set([...drag.base, ...drag.nodes.flatMap((n, i) => area.contains(new paper.Point(n[0], n[1])) ? [i] : [])])
        draw()
        return
      }
      if (drag.mode === 'orb') {
        const { orig, index } = drag, patch = dragOrb(orig, index, p)
        st.live(st.shapes.map((s) => s.id === orig.id ? { ...s, ...patch } : s))
        return
      }
      if (drag.mode === 'gizmo') {
        const { orig, kind, start } = drag
        const proportional = e.shiftKey || (orig.type === 'image' && typeof kind === 'number')
        const to = typeof kind === 'number' && !orig.iso ? snapCorner(orig, kind, start, p, proportional, e.altKey) : p
        // reshape reads the corner from the point it is given; the other handles read the pointer
        const patch = reshape(orig, kind, start, to, proportional)
        if (kind === 'rotate' && !e.shiftKey) patch.rotation = snapTurn(orig, patch.rotation!, e.altKey)
        st.live(st.shapes.map((s) => s.id === orig.id ? { ...s, ...patch } : s))
        return
      }
      if (drag.mode === 'marquee') {
        drag.end = p
        const area = new paper.Rectangle(drag.start, p), base = drag.base
        st.select(withGroups(st.shapes, st.shapes.filter((s) => base.includes(s.id) || (!s.hidden && !s.locked && (s.type === 'frame' ? area.contains(boxOf(s)) : area.intersects(boxOf(s))))).map((s) => s.id)))
        return
      }
      if (drag.mode === 'move') {
        let d = p.subtract(drag.start)
        if (!drag.moved && d.length * view.zoom < 3) return
        drag.moved = true
        let ids = withKids(parse(drag.base), st.selected)
        if (drag.alt) {
          const all: Shape[] = JSON.parse(drag.base), added = copies(all.filter((s) => ids.includes(s.id)), 0)
          drag.base = JSON.stringify([...all, ...added]); drag.alt = false
          ids = added.map((s) => s.id)
          st.select(ids)
        }
        // Shift holds the drag to 0, 45 or 90 degrees from where it began
        let constraint: Constraint
        if (e.shiftKey) {
          d = constrain(d)
          const turn = ((Math.round(d.angle / 45) % 4) + 4) % 4
          constraint = turn === 0 ? 'x' : turn === 2 ? 'y' : 'diagonal'
          if (constraint === 'x') d.y = 0
          if (constraint === 'y') d.x = 0
        }
        if (!e.altKey) {
          drag.scene ??= scene(ids)
          const found = snapMove(drag.box, d.x, d.y, { ...drag.scene, threshold: 6 / view.zoom }, constraint)
          d = new paper.Point(found.x, found.y)
          guides = found.guides
        }
        const orig = parse(drag.base)
        st.live(orig.map((s) => ids.includes(s.id) ? { ...s, x: s.x + d.x, y: s.y + d.y } : s))
        return
      }
      const id = drag.id
      const free = st.shapes.find((s) => s.id === id)?.type === 'pen'
      if (free) drag.trail.push(p)
      else p = snapPoint(p, [id], e.altKey)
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
      else if (done?.mode === 'node' || done?.mode === 'segment') {
        if (done.changed) st.commit(done.before)
        else if (done.mode === 'segment') {
          // a click on a curve, without dragging, adds a node there
          const added = addNodeAt(done.orig, done.start, 10 / view.zoom), one = single()
          if (added && one) { picked = new Set([added.index]); inserted = Date.now(); change(one, added.subs) }
        }
      } else if (done?.mode === 'corner') {
        if (done.moved) st.commit(done.before)
      } else if (done?.mode === 'nodebox') {
        if (!done.moved && !done.had && !done.base.length) st.select([]) // second click on empty space leaves the shape
      }
      else if (done?.mode === 'gizmo' || done?.mode === 'orb' || done?.mode === 'stop' || done?.mode === 'ramp') st.commit(done.before)
      else if (done?.mode === 'move') {
        if (done.moved) st.commit(done.before)
        else if (done.toggle) {
          const off = withGroups(st.shapes, [done.toggle])
          st.select(st.selected.filter((i) => !off.includes(i)))
        }
      } else if (done?.mode === 'draw') {
        const s = st.shapes.find((i) => i.id === done.id)!
        if (s.width < 3 && s.height < 3) {
          st.live(s.type === 'pen' ? st.shapes.filter((i) => i !== s)
            : st.shapes.map((i) => i !== s ? i : s.type === 'frame'
            ? { ...i, width: useBoard.getState().w, height: useBoard.getState().h } : { ...i, width: 100, height: 100 }))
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

    // Glides: wheel notches and +/- ease toward a goal instead of jumping, one redraw per frame
    let goal: { zoom: number; at: paper.Point } | null = null, zoomFrame = 0, zoomClock = 0
    let panLeft = new paper.Point(0, 0), panFrame = 0, panClock = 0
    let batch = { x: 0, y: 0, zoom: 1, at: new paper.Point(0, 0) }, batchFrame = 0
    const stopMotion = () => {
      goal = null; panLeft = new paper.Point(0, 0); batch = { x: 0, y: 0, zoom: 1, at: batch.at }
      cancelAnimationFrame(zoomFrame); cancelAnimationFrame(panFrame); cancelAnimationFrame(batchFrame)
      zoomFrame = panFrame = batchFrame = 0
    }
    const zoomTick = (now: number) => {
      zoomFrame = 0
      if (!goal) return
      const dt = Math.min(48, now - zoomClock || 16), gap = Math.log(goal.zoom / view.zoom)
      zoomClock = now
      const done = Math.abs(gap) < 0.002
      zoomAt(goal.at, Math.exp(done ? gap : gap * (1 - Math.exp(-dt / 85))))
      if (done) goal = null
      else zoomFrame = requestAnimationFrame(zoomTick)
    }
    const glideZoom = (at: paper.Point, factor: number) => {
      goal = { zoom: Math.max(0.05, Math.min(16, (goal?.zoom ?? view.zoom) * factor)), at }
      if (!zoomFrame) { zoomClock = performance.now(); zoomFrame = requestAnimationFrame(zoomTick) }
    }
    const panTick = (now: number) => {
      panFrame = 0
      const dt = Math.min(48, now - panClock || 16)
      panClock = now
      let step = panLeft.multiply(1 - Math.exp(-dt / 80))
      if (panLeft.subtract(step).length < 0.4) step = panLeft
      panLeft = panLeft.subtract(step)
      pan(step.x, step.y)
      if (panLeft.length) panFrame = requestAnimationFrame(panTick)
    }
    const glidePan = (dx: number, dy: number) => {
      panLeft = panLeft.add(new paper.Point(dx, dy))
      if (!panFrame) { panClock = performance.now(); panFrame = requestAnimationFrame(panTick) }
    }
    // trackpads already send smooth deltas: just fold a frame's worth into one redraw
    const flush = () => {
      batchFrame = 0
      const { x, y, zoom, at } = batch
      batch = { x: 0, y: 0, zoom: 1, at }
      if (x || y) pan(x, y)
      if (zoom !== 1) zoomAt(at, zoom)
    }
    const zoomStep = (factor: number) => glideZoom(new paper.Point(view.viewSize.width / 2, view.viewSize.height / 2), factor)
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
      stopMotion()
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

    // A notched mouse wheel and a trackpad both send wheel events: tell them apart
    let lastKind = 'mouse', lastAt = 0
    const isMouse = (e: WheelEvent) => {
      const notch = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY
      let mouse = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 40 && (Number.isInteger(e.deltaY) || (!!notch && Math.abs(notch) % 120 === 0)))
      // the tail of a trackpad flick can look like big notches
      if (mouse && lastKind === 'pad' && e.timeStamp - lastAt < 100) mouse = false
      lastKind = mouse ? 'mouse' : 'pad'; lastAt = e.timeStamp
      return mouse
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view.viewSize.height : 1
      const dx = e.deltaX * unit, dy = e.deltaY * unit, at = local(e), mouse = isMouse(e)
      if (e.ctrlKey || e.metaKey || (mouse && !e.shiftKey && useView.getState().wheel === 'zoom')) {
        if (mouse) glideZoom(at, Math.exp(-Math.sign(dy) * 0.2 * Math.min(3, Math.max(1, Math.round(Math.abs(dy) / 100)))))
        else { batch.zoom *= Math.exp(-Math.max(-50, Math.min(50, dy)) * 0.005); batch.at = at; batchFrame ||= requestAnimationFrame(flush) }
      } else if (mouse) {
        e.shiftKey ? glidePan(-(dx || dy), 0) : glidePan(-dx, -dy) // Shift turns the wheel sideways
      } else { batch.x -= dx; batch.y -= dy; batchFrame ||= requestAnimationFrame(flush) }
    }

    const modifiers = (e: KeyboardEvent) => {
      if (e.key === 'Alt') e.preventDefault() // keeps the browser menu from taking focus
      if (drag && (drag.mode === 'move' || drag.mode === 'gizmo' || drag.mode === 'draw')) {
        if (pointer) move({ ...pointer, shiftKey: e.shiftKey, altKey: e.altKey } as PointerEvent)
        draw()
      } else if (!drag && measuring !== e.altKey) { measuring = e.altKey; draw() }
    }
    const leave = () => { if (!drag) { pointer = null; if (measuring) draw() } }
    const typing = (e: Event) => (e.target as HTMLElement).matches('input, textarea, select') || !!(e.target as HTMLElement).closest('dialog')
    const keydown = (e: KeyboardEvent) => {
      if (typing(e)) return
      if (e.key === 'Alt' || e.key === 'Shift') return modifiers(e)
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
      if (st.tool === 'corner') {
        if (e.key === 'Escape') { if (picked.size) { picked = new Set(); draw() } else st.setTool('select'); return }
        // Delete squares off the picked corners instead of removing the whole shape
        const one = single()
        if ((e.key === 'Delete' || e.key === 'Backspace') && one && canCorner(one)) {
          e.preventDefault()
          if (picked.size) st.edit((all) => all.map((s) => s.id === one.id ? setCorners(s, [...picked], { r: 0 }).shape : s))
          return
        }
      }
      if (st.tool === 'node') {
        const mod = e.ctrlKey || e.metaKey
        if (e.key === 'Escape') { if (picked.size) { picked = new Set(); draw() } else st.setTool('select'); return }
        if (e.key === 'Enter') { picked = new Set(); st.setTool('select'); return }
        if (mod && key === 'a') { e.preventDefault(); nodeAction('select-all'); return }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); nodeAction('delete'); return }
        if (e.key === 'Insert') { e.preventDefault(); nodeAction('insert'); return }
        const kind = e.shiftKey && !mod ? ({ c: 'corner', s: 'smooth', y: 'symmetric', a: 'auto' } as Record<string, string>)[key] : undefined
        if (kind) { e.preventDefault(); nodeAction(kind); return }
        const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
        const one = single(), subs = one && toSubs(one)
        if (step && picked.size && one && subs) {
          e.preventDefault()
          const n = e.shiftKey ? 10 : 1
          const nodes = flat(subs).map((q, i) => picked.has(i) ? [q[0] + step[0] * n, q[1] + step[1] * n, ...q.slice(2)] : q)
          change(one, relaxAll(unflat(subs, nodes)), 'nodes' + one.id)
          return
        }
      }
      const g = ramp(), stop = useGradient.getState().stop
      if (g && stop !== null && (e.key === 'Delete' || e.key === 'Backspace')) {
        // the end stops define the line, so only interior ones can go; the shape is never deleted here
        e.preventDefault()
        if (typeof stop === 'number') {
          st.edit((all) => all.map((s) => s.id === g.id ? { ...s, ...removeStop(s, stop) } : s))
          useGradient.setState({ stop: 'from' })
        }
        return
      }
      if (stop !== null && e.key === 'Escape') { useGradient.setState({ stop: null }); return }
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
          if (e.shiftKey || st.selected.length > 1) st.edit((all) => all.map((s) => st.selected.includes(s.id) ? { ...s, group, compound: undefined } : s))
        }
        if (key === 'z' || key === 'y') { e.preventDefault(); key === 'y' || e.shiftKey ? st.redo() : st.undo() }
        if (key === 'a') { e.preventDefault(); st.select(st.shapes.filter((i) => !i.hidden && !i.locked).map((i) => i.id)) }
        return
      }
      if (e.altKey) return
      const tool = ({ v: 'select', r: 'rectangle', o: 'ellipse', p: 'pen', b: 'pencil', n: 'node', a: 'node', t: 'text', f: 'frame', l: 'facet', g: 'gradient', c: 'corner' } as const)[e.key.toLowerCase() as 'v']
      if (tool) st.setTool(tool)
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected.length) {
        const gone = withKids(st.shapes, st.selected)
        st.edit((all) => all.filter((i) => !gone.includes(i.id)))
        st.select([])
      }
    }
    const keyup = (e: KeyboardEvent) => {
      if ((e.key === 'Alt' || e.key === 'Shift') && !typing(e)) return modifiers(e)
      if (e.code !== 'Space' || typing(e)) return
      e.preventDefault(); space = false; canvas.style.cursor = cursorFor(useStore.getState().tool)
    }
    const release = () => { space = false; if (measuring) { measuring = false; draw() } canvas.style.cursor = cursorFor(useStore.getState().tool) }

    const fit = () => {
      stopMotion()
      const { w, h } = useBoard.getState()
      const { width, height } = view.viewSize
      view.zoom = Math.max(0.05, Math.min((width - 64) / w, (height - 64) / h))
      view.center = new paper.Point(w / 2, h / 2)
    }
    let fitted = false
    const reveal = () => {
      if (window.innerWidth >= 768) return
      stopMotion()
      const { shapes, selected } = useStore.getState()
      const picked = shapes.filter((s) => selected.includes(s.id)).map(boundsOf)
      const { w, h } = useBoard.getState()
      const area = picked.length ? picked.reduce((a, b) => a.unite(b)) : new paper.Rectangle(0, 0, w, h)
      const { width, height } = view.viewSize, top = 8, bottom = height * 0.5
      view.zoom = Math.max(0.05, Math.min(2, (width - 48) / Math.max(area.width, 1), (bottom - top - 24) / Math.max(area.height, 1)))
      view.center = area.center.add(new paper.Point(0, (height / 2 - (top + bottom) / 2) / view.zoom))
      draw()
    }
    window.addEventListener('canvas-reveal', reveal)
    const unsubscribeBoard = useBoard.subscribe((now, old) => { if (now.w !== old.w || now.h !== old.h) fit(); draw() })

    // Node actions come from the bar, the keyboard and double-clicks. Nothing picked means every node.
    const change = (one: Shape, subs: Sub[], key = '') =>
      useStore.getState().edit((all) => all.map((s) => s.id === one.id ? rewrite(s, subs) : s), key)
    const toggleKind = (i: number) => {
      const one = single(), subs = one && toSubs(one)
      if (!one || !subs) return
      picked = new Set([i])
      change(one, convertNodes(subs, [i], kindOf(flat(subs)[i]) === CORNER ? SMOOTH : CORNER))
    }
    const nodeAction = (kind: string) => {
      const one = single(), subs = one && toSubs(one)
      if (!one || !subs) return
      const some = [...picked], all = flat(subs).map((_, i) => i), chosen = some.length ? some : all
      if (kind === 'select-all') { picked = new Set(all); draw(); return }
      if (kind === 'delete') {
        if (!some.length) return // never wipes the whole path
        const left = deleteNodes(subs, some)
        if (left) { picked = new Set(); change(one, left) }
        return
      }
      if (kind === 'insert') {
        const added = insertBetween(subs, some)
        if (added) { picked = new Set(added.picks); change(one, added.subs) }
        return
      }
      if (kind === 'break' || kind === 'close' || kind === 'simplify') {
        const next = kind === 'break' ? breakAt(subs, some) : kind === 'close' ? closeCurves(subs, some) : smoothCurves(subs, some)
        if (next) { picked = new Set(); change(one, next) }
        return
      }
      const to = ({ corner: CORNER, smooth: SMOOTH, symmetric: SYMMETRIC, auto: AUTO } as Record<string, number>)[kind]
      if (to !== undefined) change(one, convertNodes(subs, chosen, to))
    }
    const onNode = (e: Event) => nodeAction((e as CustomEvent<string>).detail)
    window.addEventListener('node-action', onNode)

    const dblclick = (e: MouseEvent) => {
      const st = useStore.getState(), p = view.viewToProject(local(e))
      if (st.tool === 'node') {
        const one = single(), subs = one && toSubs(one)
        if (!one || !subs || Date.now() - inserted < 600) return // the first click already added a node
        const i = flat(subs).findIndex((n) => p.getDistance(new paper.Point(n[0], n[1])) * view.zoom < 9)
        if (i >= 0) return toggleKind(i) // double-click a node: sharp <-> smooth
        const added = addNodeAt(subs, p, 7 / view.zoom) // double-click a curve: new node
        if (added) { picked = new Set([added.index]); change(one, added.subs) }
        return
      }
      const g = ramp()
      if (g) {
        if (stopHit(g, p, useGradient.getState().stop, 10) !== null) return
        const t = lineHit(g, p, 8)
        if (t !== null) {
          const added = addStop(g, t)
          st.edit((all) => all.map((s) => s.id === g.id ? { ...s, ...added.patch } : s))
          useGradient.setState({ id: g.id, stop: added.key })
          return
        }
      }
      if (st.tool !== 'select') return
      const s = hit(p, st.shapes)
      if (s && toSubs(s)) { picked = new Set(); st.select([s.id]); st.setTool('node') }
    }
    canvas.addEventListener('dblclick', dblclick)
    canvas.addEventListener('gesturestart', noGesture)
    window.addEventListener('canvas-zoom', onZoom)
    const dragover = (e: DragEvent) => e.preventDefault()
    const addImages = (list: File[], at: paper.Point) => {
      list.filter((f) => f.type.startsWith('image/')).forEach((file, i) => {
        const reader = new FileReader()
        reader.onload = () => {
          const img = new Image()
          img.onload = () => {
            const big = Math.max(img.width, img.height)
            if (big > 2048 && file.type !== 'image/svg+xml') {
              const small = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * 2048 / big), height: Math.round(img.height * 2048 / big) })
              small.getContext('2d')!.drawImage(img, 0, 0, small.width, small.height)
              img.src = small.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92) // loads again, then lands here small
              return
            }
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
    const drop = (e: DragEvent) => {
      e.preventDefault()
      addImages(Array.from(e.dataTransfer?.files ?? []), view.viewToProject(local(e)))
    }
    // the Import button places pictures in the middle of what is on screen
    const onImport = (e: Event) => addImages((e as CustomEvent<File[]>).detail, view.center)
    window.addEventListener('canvas-import', onImport)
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
    const unsubscribeStop = useGradient.subscribe(draw)
    document.fonts.addEventListener('loadingdone', draw) // text redraws once a web font arrives
    canvas.addEventListener('pointerdown', touchDown)
    canvas.addEventListener('pointermove', touchMove)
    canvas.addEventListener('pointerup', touchUp)
    canvas.addEventListener('pointerleave', leave)
    canvas.addEventListener('pointercancel', touchUp)
    canvas.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', release)
    return () => {
      document.fonts.removeEventListener('loadingdone', draw)
      resize.disconnect(); unsubscribeBoard(); unsubscribe(); unsubscribeFx(); unsubscribeStop(); cancelAnimationFrame(frame); cancelAnimationFrame(paintFrame)
      canvas.removeEventListener('dblclick', dblclick)
      canvas.removeEventListener('gesturestart', noGesture)
      window.removeEventListener('canvas-zoom', onZoom)
      window.removeEventListener('node-action', onNode)
      stopMotion()
      window.removeEventListener('canvas-reveal', reveal)
      canvas.removeEventListener('dragover', dragover)
      canvas.removeEventListener('drop', drop)
      window.removeEventListener('canvas-import', onImport)
      canvas.removeEventListener('pointerdown', touchDown)
      canvas.removeEventListener('pointermove', touchMove)
      canvas.removeEventListener('pointerup', touchUp)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('pointercancel', touchUp)
      canvas.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', release)
      ui.remove()
      artLayer.activate()
      artLayer.removeChildren() // keep the project: panels measure shapes during render
    }
  }, [])

  return (
    <div ref={host} className="absolute inset-0 overflow-hidden bg-bg">
      <div ref={sheet} aria-hidden className="pointer-events-none absolute bg-white ring-1 ring-black/60" />
      <canvas ref={print} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
      <canvas ref={ref} className="absolute inset-0 touch-none" />
    </div>
  )
}
