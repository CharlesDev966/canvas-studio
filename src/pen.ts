import paper from 'paper'
import { makeFace } from './geometry'
import type { Shape } from './store'

// x, y, inX, inY, outX, outY (handles are relative), then an optional node type
export type N = number[]
export const CORNER = 0, SMOOTH = 1, SYMMETRIC = 2, AUTO = 3

const long = (n: N, k: 2 | 4) => Math.hypot(n[k], n[k + 1]) > 1e-6

// Shapes that never stored a type are read from their handles
export function kindOf(n: N): number {
  if (n[6] !== undefined) return n[6]
  const a = Math.hypot(n[2], n[3]), b = Math.hypot(n[4], n[5])
  if (a < 1e-6 || b < 1e-6) return CORNER
  return n[2] * n[4] + n[3] * n[5] < 0 && Math.abs(n[2] * n[5] - n[3] * n[4]) < 1e-3 * a * b ? SMOOTH : CORNER
}

export const pathOf = (nodes: N[], closed = false) => new paper.Path({
  segments: nodes.map((n) => new paper.Segment(new paper.Point(n[0], n[1]), new paper.Point(n[2], n[3]), new paper.Point(n[4], n[5]))),
  closed
})

export const read = (path: paper.Path): N[] => path.segments.map((s) => [s.point.x, s.point.y, s.handleIn.x, s.handleIn.y, s.handleOut.x, s.handleOut.y])

// Store nodes relative to the bounding box, so resizing the box reshapes the curve
export function fit(nodes: N[], closed: boolean): Partial<Shape> {
  const path = pathOf(nodes, closed), b = path.bounds.clone(), w = b.width || 1, h = b.height || 1
  path.remove()
  return {
    type: 'pen', x: b.x, y: b.y, width: b.width, height: b.height, rotation: 0, closed,
    nodes: nodes.map((n) => [(n[0] - b.x) / w, (n[1] - b.y) / h, n[2] / w, n[3] / h, n[4] / w, n[5] / h, ...n.slice(6)]),
    points: undefined, radius: undefined, d: undefined
  }
}

export const absolute = (s: Shape): N[] => s.nodes!.map((n) =>
  [s.x + n[0] * s.width, s.y + n[1] * s.height, n[2] * s.width, n[3] * s.height, n[4] * s.width, n[5] * s.height, ...n.slice(6)])

// Editable anchors for any single-outline vector shape, with rotation baked in
export function toNodes(s: Shape): { nodes: N[]; closed: boolean } | null {
  if (!['pen', 'path', 'rectangle', 'ellipse'].includes(s.type) || s.iso || s.extrude || s.facet) return null
  const item = makeFace(s)
  const path = item instanceof paper.CompoundPath && item.children.length === 1 ? item.children[0] : item
  const out = path instanceof paper.Path ? { nodes: read(path), closed: path.closed } : null
  item.remove()
  if (out && s.type === 'pen' && s.nodes?.length === out.nodes.length) s.nodes.forEach((n, i) => { if (n[6] !== undefined) out.nodes[i].push(n[6]) })
  return out
}

export function insertAt(nodes: N[], closed: boolean, at: paper.Point, reach: number) {
  const path = pathOf(nodes, closed), loc = path.getNearestLocation(at)
  let result: { nodes: N[]; index: number } | null = null
  if (loc && loc.point.getDistance(at) < reach) {
    const seg = path.divideAt(loc)
    if (seg) {
      const old = nodes.map((n) => n[6])
      old.splice(seg.index, 0, undefined as unknown as number) // the new node gets its type from its handles
      result = { nodes: read(path).map((n, i) => (old[i] === undefined ? n : [...n, old[i]])), index: seg.index }
    }
  }
  path.remove()
  return result
}

export function constrain(v: paper.Point) {
  const a = Math.round(v.angle / 45) * 45
  return new paper.Point({ length: v.length, angle: a })
}

// Outline, handles and anchors: diamonds are corners, squares smooth, circles auto-smooth
export function overlay(nodes: N[], closed: boolean, picked: Set<number>, zoom: number) {
  const accent = new paper.Color('#3e91ff'), white = new paper.Color('#fff')
  const style = (i: paper.Item, fill: paper.Color | null) => { i.strokeColor = accent; i.strokeWidth = 1 / zoom; i.fillColor = fill }
  style(pathOf(nodes, closed), null)
  nodes.forEach((n, i) => {
    const p = new paper.Point(n[0], n[1])
    for (const k of [2, 4]) if (n[k] || n[k + 1]) {
      const h = p.add(new paper.Point(n[k], n[k + 1]))
      style(new paper.Path.Line(p, h), null)
      style(new paper.Path.Circle(h, 3.5 / zoom), white)
    }
    const kind = kindOf(n), r = 4 / zoom, fill = picked.has(i) ? accent : white
    if (kind === AUTO) style(new paper.Path.Circle(p, r * 1.1), fill)
    else if (kind === CORNER) {
      const diamond = new paper.Path.RegularPolygon(p, 4, r * 1.3)
      diamond.rotate(45)
      style(diamond, fill)
    }
    else style(new paper.Path.Rectangle(new paper.Rectangle(p.x - r, p.y - r, 2 * r, 2 * r)), fill)
  })
}

// Handles for AUTO nodes follow their neighbours: along the line between them, a third of the way each side
export function relax(nodes: N[], closed: boolean, only?: number[]): N[] {
  const out = nodes.map((n) => [...n]), len = nodes.length
  for (const i of only ?? nodes.map((_, k) => k).filter((k) => kindOf(nodes[k]) === AUTO)) {
    const before = closed ? nodes[(i + len - 1) % len] : nodes[i - 1], after = closed ? nodes[(i + 1) % len] : nodes[i + 1], n = out[i]
    n[2] = n[3] = n[4] = n[5] = 0
    if (!before || !after) continue // the ends of an open path have nothing to curve between
    const a = new paper.Point(before[0], before[1]), b = new paper.Point(after[0], after[1]), c = new paper.Point(n[0], n[1])
    const along = b.subtract(a)
    if (along.length < 1e-9) continue
    const u = along.normalize(), back = u.multiply(-a.getDistance(c) / 3), ahead = u.multiply(b.getDistance(c) / 3)
    n[2] = back.x; n[3] = back.y; n[4] = ahead.x; n[5] = ahead.y
  }
  return out
}

// Turn the chosen nodes into one kind. Smooth and symmetric keep a node's own handles when it has them.
export function convert(nodes: N[], closed: boolean, picks: number[], kind: number): N[] {
  const out = nodes.map((n) => [...n]), auto = relax(out, closed, picks)
  for (const i of picks) {
    const n = out[i], a = long(n, 2), b = long(n, 4)
    if (kind === CORNER) n[2] = n[3] = n[4] = n[5] = 0
    else if (kind === AUTO || (!a && !b)) [n[2], n[3], n[4], n[5]] = auto[i].slice(2, 6)
    else if (a && b) {
      const into = new paper.Point(n[2], n[3]), outo = new paper.Point(n[4], n[5])
      let dir = outo.normalize().subtract(into.normalize()).normalize()
      if (!dir.length) dir = outo.normalize()
      const lo = kind === SYMMETRIC ? (into.length + outo.length) / 2 : outo.length, li = kind === SYMMETRIC ? lo : into.length
      n[4] = dir.x * lo; n[5] = dir.y * lo; n[2] = -dir.x * li; n[3] = -dir.y * li
    } else {
      const from = a ? 2 : 4, to = a ? 4 : 2 // only one handle: mirror it
      n[to] = -n[from]; n[to + 1] = -n[from + 1]
    }
    n[6] = kind
  }
  return relax(out, closed)
}

// Move one handle; the other follows according to the node's kind. Alt breaks the link for good.
export function dragHandle(n: N, part: 2 | 4, v: paper.Point, independent: boolean) {
  n[part] = v.x; n[part + 1] = v.y
  if (independent) { n[6] = CORNER; return }
  follow(n, part)
}

function follow(n: N, moved: 2 | 4) {
  const kind = kindOf(n), other = moved === 2 ? 4 : 2, v = new paper.Point(n[moved], n[moved + 1]), keep = Math.hypot(n[other], n[other + 1])
  if (kind === SYMMETRIC) { n[other] = -v.x; n[other + 1] = -v.y }
  else if ((kind === SMOOTH || kind === AUTO) && keep && v.length) { n[other] = -v.x / v.length * keep; n[other + 1] = -v.y / v.length * keep }
  if (kind === AUTO) n[6] = SMOOTH // shaped by hand now
}

// Drag a point of a curve: its two end handles move so the curve follows the cursor
export function bend(nodes: N[], closed: boolean, index: number, time: number, d: paper.Point): N[] {
  const out = nodes.map((n) => [...n]), a = out[index], b = out[(index + 1) % out.length]
  const u = Math.min(0.85, Math.max(0.15, time)), c = 1 / (3 * u * (1 - u) * ((1 - u) ** 2 + u ** 2))
  a[4] += d.x * (1 - u) * c; a[5] += d.y * (1 - u) * c
  b[2] += d.x * u * c; b[3] += d.y * u * c
  follow(a, 4); follow(b, 2)
  return relax(out, closed)
}
