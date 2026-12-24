import paper from 'paper'
import { makeFace } from './geometry'
import type { Shape } from './store'

export type N = number[] // x, y, inX, inY, outX, outY (handles are relative)

export const pathOf = (nodes: N[], closed = false) => new paper.Path({
  segments: nodes.map((n) => new paper.Segment(new paper.Point(n[0], n[1]), new paper.Point(n[2], n[3]), new paper.Point(n[4], n[5]))),
  closed
})

const read = (path: paper.Path): N[] => path.segments.map((s) => [s.point.x, s.point.y, s.handleIn.x, s.handleIn.y, s.handleOut.x, s.handleOut.y])

// Store nodes relative to the bounding box, so resizing the box reshapes the curve
export function fit(nodes: N[], closed: boolean): Partial<Shape> {
  const path = pathOf(nodes, closed), b = path.bounds.clone(), w = b.width || 1, h = b.height || 1
  path.remove()
  return {
    type: 'pen', x: b.x, y: b.y, width: b.width, height: b.height, rotation: 0, closed,
    nodes: nodes.map((n) => [(n[0] - b.x) / w, (n[1] - b.y) / h, n[2] / w, n[3] / h, n[4] / w, n[5] / h]),
    points: undefined, radius: undefined, d: undefined
  }
}

export const absolute = (s: Shape): N[] => s.nodes!.map((n) =>
  [s.x + n[0] * s.width, s.y + n[1] * s.height, n[2] * s.width, n[3] * s.height, n[4] * s.width, n[5] * s.height])

// Editable anchors for any single-outline vector shape, with rotation baked in
export function toNodes(s: Shape): { nodes: N[]; closed: boolean } | null {
  if (!['pen', 'path', 'rectangle', 'ellipse'].includes(s.type) || s.iso || s.extrude || s.facet) return null
  const item = makeFace(s)
  const path = item instanceof paper.CompoundPath && item.children.length === 1 ? item.children[0] : item
  const out = path instanceof paper.Path ? { nodes: read(path), closed: path.closed } : null
  item.remove()
  return out
}

export function insertAt(nodes: N[], closed: boolean, at: paper.Point, reach: number) {
  const path = pathOf(nodes, closed), loc = path.getNearestLocation(at)
  let result: { nodes: N[]; index: number } | null = null
  if (loc && loc.point.getDistance(at) < reach) {
    const seg = path.divideAt(loc)
    if (seg) result = { nodes: read(path), index: seg.index }
  }
  path.remove()
  return result
}

export function constrain(v: paper.Point) {
  const a = Math.round(v.angle / 45) * 45
  return new paper.Point({ length: v.length, angle: a })
}

// Outline, anchor squares and handle circles
export function overlay(nodes: N[], closed: boolean, active: number, zoom: number) {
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
    style(new paper.Path.Rectangle(new paper.Rectangle(p.x - 4 / zoom, p.y - 4 / zoom, 8 / zoom, 8 / zoom)), i === active ? accent : white)
  })
}
