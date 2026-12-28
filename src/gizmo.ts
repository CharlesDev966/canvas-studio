import paper from 'paper'
import { lineOf, offsetAt, paint, stopsOf, toWorld, type StopKey } from './gradient'
import type { Shape } from './store'

const BLUE = '#3B82F6'

// The line and one node per stop, in canvas coordinates
export function gizmoPoints(s: Shape) {
  const { from, end } = lineOf(s)
  const a = toWorld(s, from), b = toWorld(s, end)
  return { a, b, nodes: stopsOf(s).map((t) => ({ ...t, point: a.add(b.subtract(a).multiply(t.at)) })) }
}

// The nearest stop node under the pointer; the picked one wins a tie
export function stopHit(s: Shape, p: paper.Point, picked: StopKey | null, reach: number) {
  return gizmoPoints(s).nodes
    .map((n) => ({ key: n.key, d: n.point.getDistance(p) * paper.view.zoom - (n.key === picked ? 1 : 0) }))
    .filter((n) => n.d < reach).sort((x, y) => x.d - y.d)[0]?.key ?? null
}

// The offset under the pointer when it is on the line, otherwise null
export function lineHit(s: Shape, p: paper.Point, reach: number) {
  const { a, b } = gizmoPoints(s), t = offsetAt(s, p)
  return a.add(b.subtract(a).multiply(t)).getDistance(p) * paper.view.zoom < reach ? t : null
}

// Drawn into whichever layer is active: the caller activates the non-exporting overlay
export function drawGizmo(s: Shape, picked: StopKey | null) {
  const px = 1 / paper.view.zoom, { a, b, nodes } = gizmoPoints(s)
  for (const [color, width] of [['#ffffff', 3.5], [BLUE, 1.5]] as const) {
    const line = new paper.Path.Line(a, b)
    line.strokeColor = new paper.Color(color)
    line.strokeWidth = width * px
    line.strokeCap = 'round'
  }
  for (const n of [...nodes].sort((x) => (x.key === picked ? 1 : -1))) {
    const r = (typeof n.key === 'number' ? 5.5 : 6.5) * px, on = n.key === picked
    const ring = new paper.Path.Circle(n.point, r + (on ? 3 : 1.5) * px)
    ring.fillColor = new paper.Color(on ? BLUE : 'rgba(0,0,0,0.45)')
    const rim = new paper.Path.Circle(n.point, r + 0.5 * px)
    rim.fillColor = new paper.Color('#ffffff')
    const dot = new paper.Path.Circle(n.point, r - 1.5 * px)
    dot.fillColor = paint(n.color, Math.max(0.15, n.alpha))
  }
}
