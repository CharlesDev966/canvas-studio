// Snapping maths in canvas units. No drawing and no store, so every drag can share it.
export type Box = { left: number; top: number; right: number; bottom: number }
export type Axis = 'x' | 'y'
export type Guide =
  // axis 'x' is a vertical line at x = at, running from..to in y; marks are where boxes meet it
  | { kind: 'align'; axis: Axis; at: number; from: number; to: number; marks: number[] }
  // axis 'x' is a gap measured along x, from..to, drawn at y = at
  | { kind: 'gap'; axis: Axis; from: number; to: number; at: number }
  | { kind: 'angle'; x: number; y: number; angle: number; length: number }
export interface Scene {
  board: Box
  others: Box[] // other visible objects
  threshold: number // canvas units: 6 screen px / zoom
  pixel: boolean // fall back to whole numbers
}
export type Constraint = 'x' | 'y' | 'diagonal' | undefined

const same = 0.01
const lo = (b: Box, a: Axis) => (a === 'x' ? b.left : b.top)
const hi = (b: Box, a: Axis) => (a === 'x' ? b.right : b.bottom)
const cross = (a: Axis): Axis => (a === 'x' ? 'y' : 'x')
const lines = (b: Box, a: Axis) => [lo(b, a), (lo(b, a) + hi(b, a)) / 2, hi(b, a)]
const overlaps = (p: Box, q: Box, a: Axis) => Math.min(hi(p, a), hi(q, a)) - Math.max(lo(p, a), lo(q, a)) > 0
export const shift = (b: Box, x: number, y: number): Box => ({ left: b.left + x, right: b.right + x, top: b.top + y, bottom: b.bottom + y })
export const pointBox = (x: number, y: number): Box => ({ left: x, right: x, top: y, bottom: y })
export const union = (list: Box[]): Box => list.reduce((a, b) => ({
  left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom)
}))

const nearer = (a: number | null, b: number | null) => (a === null ? b : b === null || Math.abs(a) <= Math.abs(b) ? a : b)

// The smallest move that puts one of `moving` on an edge or centre line
export function alignDelta(axis: Axis, moving: number[], scene: Scene) {
  let best: number | null = null
  for (const b of [scene.board, ...scene.others]) {
    for (const t of lines(b, axis)) for (const m of moving) {
      if (Math.abs(t - m) <= scene.threshold) best = nearer(best, t - m)
    }
  }
  return best
}

// Neighbouring pairs, in line with the box, with a clear space between them
function pairs(axis: Axis, box: Box, others: Box[]) {
  const row = others.filter((o) => overlaps(o, box, cross(axis)))
  const found: [Box, Box][] = []
  for (const a of row) for (const b of row) {
    if (hi(a, axis) >= lo(b, axis)) continue
    if (row.some((o) => o !== a && o !== b && lo(o, axis) < lo(b, axis) && hi(o, axis) > hi(a, axis))) continue
    found.push([a, b])
  }
  return found
}

function spacingDelta(axis: Axis, box: Box, scene: Scene) {
  let best: number | null = null
  const size = hi(box, axis) - lo(box, axis)
  for (const [a, b] of pairs(axis, box, scene.others)) {
    const gap = (lo(b, axis) - hi(a, axis) - size) / 2
    if (gap <= 0) continue
    const delta = hi(a, axis) + gap - lo(box, axis)
    if (Math.abs(delta) <= scene.threshold) best = nearer(best, delta)
  }
  return best
}

// Guides only ever describe what is exactly true of the final position
export function alignGuides(box: Box, scene: Scene): Guide[] {
  const out: Guide[] = []
  for (const axis of ['x', 'y'] as const) {
    const side = cross(axis), moving = lines(box, axis)
    const found = new Map<number, { at: number; from: number; to: number; marks: number[] }>()
    for (const b of [scene.board, ...scene.others]) {
      lines(b, axis).forEach((t, i) => {
        moving.forEach((m, j) => {
          if (Math.abs(t - m) > same) return
          const key = Math.round(t * 100)
          const g = found.get(key) ?? found.set(key, { at: t, from: Infinity, to: -Infinity, marks: [] }).get(key)!
          // edges meet at their two ends, centre lines at the middle
          for (const [shape, line] of [[b, i], [box, j]] as const) {
            g.from = Math.min(g.from, lo(shape, side)); g.to = Math.max(g.to, hi(shape, side))
            const points = line === 1 ? [(lo(shape, side) + hi(shape, side)) / 2] : [lo(shape, side), hi(shape, side)]
            for (const p of points) if (!g.marks.some((v) => Math.abs(v - p) < same)) g.marks.push(p)
          }
        })
      })
    }
    found.forEach((g) => out.push({ kind: 'align', axis, ...g }))
  }
  return out
}

function gapGuides(box: Box, scene: Scene): Guide[] {
  const out: Guide[] = []
  for (const axis of ['x', 'y'] as const) {
    const side = cross(axis)
    for (const [a, b] of pairs(axis, box, scene.others)) {
      const before = lo(box, axis) - hi(a, axis), after = lo(b, axis) - hi(box, axis)
      if (before <= 0 || Math.abs(before - after) > same) continue
      const at = (Math.max(lo(a, side), lo(b, side), lo(box, side)) + Math.min(hi(a, side), hi(b, side), hi(box, side))) / 2
      const y = Number.isFinite(at) ? at : (lo(box, side) + hi(box, side)) / 2
      out.push({ kind: 'gap', axis, from: hi(a, axis), to: lo(box, axis), at: y }, { kind: 'gap', axis, from: hi(box, axis), to: lo(b, axis), at: y })
      break
    }
  }
  return out
}

const pull = (axis: Axis, box: Box, scene: Scene) => nearer(alignDelta(axis, lines(box, axis), scene), spacingDelta(axis, box, scene))
const whole = (v: number) => Math.round(v) - v

// Where a box dragged by (x, y) should really land
export function snapMove(box: Box, x: number, y: number, scene: Scene, constraint?: Constraint) {
  if (constraint === 'x') y = 0
  if (constraint === 'y') x = 0
  if (constraint === 'diagonal') {
    // both axes move by the same amount, so only the nearer snap can win
    const sx = Math.sign(x) || 1, sy = Math.sign(y) || 1
    let size = (Math.abs(x) + Math.abs(y)) / 2
    const moved = shift(box, sx * size, sy * size)
    const dx = pull('x', moved, scene), dy = pull('y', moved, scene)
    if (dx !== null && (dy === null || Math.abs(dx) <= Math.abs(dy))) size += dx * sx
    else if (dy !== null) size += dy * sy
    else if (scene.pixel) size += whole(moved.left) * sx
    x = sx * size; y = sy * size
  } else {
    const moved = shift(box, x, y)
    if (constraint !== 'y') x += pull('x', moved, scene) ?? (scene.pixel ? whole(moved.left) : 0)
    if (constraint !== 'x') y += pull('y', moved, scene) ?? (scene.pixel ? whole(moved.top) : 0)
  }
  const end = shift(box, x, y)
  return { x, y, guides: [...alignGuides(end, scene), ...gapGuides(end, scene)] }
}

export function snapPoint(x: number, y: number, scene: Scene) {
  x += alignDelta('x', [x], scene) ?? (scene.pixel ? whole(x) : 0)
  y += alignDelta('y', [y], scene) ?? (scene.pixel ? whole(y) : 0)
  return { x, y, guides: alignGuides(pointBox(x, y), scene) }
}

// Proportional resizing: the corner stays on the ray anchor + k * v, so only one axis can snap
export function snapScale(anchor: { x: number; y: number }, v: { x: number; y: number }, k: number, scene: Scene) {
  let best: number | null = null, rounded: number | null = null
  for (const axis of ['x', 'y'] as const) {
    if (Math.abs(v[axis]) < 1e-6) continue
    const at = anchor[axis] + k * v[axis], delta = alignDelta(axis, [at], scene)
    if (delta !== null) best = nearer(best, delta / v[axis])
    else if (scene.pixel) rounded = nearer(rounded, whole(at) / v[axis])
  }
  k += best ?? rounded ?? 0
  const x = anchor.x + k * v.x, y = anchor.y + k * v.y
  return { x, y, guides: alignGuides(pointBox(x, y), scene) }
}

export type Measure = { x1: number; y1: number; x2: number; y2: number; value: number; reach?: [number, number, number, number] }

// Distances from box a to box b: the gap between them, or edge offsets when they overlap
export function measure(a: Box, b: Box): Measure[] {
  const out: Measure[] = []
  let apart = false
  for (const axis of ['x', 'y'] as const) {
    const side = cross(axis)
    const span = hi(a, axis) <= lo(b, axis) ? [hi(a, axis), lo(b, axis)] : hi(b, axis) <= lo(a, axis) ? [lo(a, axis), hi(b, axis)] : null
    if (!span) continue
    apart = true
    const from = Math.max(lo(a, side), lo(b, side)), to = Math.min(hi(a, side), hi(b, side))
    const at = from < to ? (from + to) / 2 : (lo(a, side) + hi(a, side)) / 2
    const [p, q] = span
    // a dashed lead reaches the other box when the two are not in line
    const edge = at < lo(b, side) ? lo(b, side) : at > hi(b, side) ? hi(b, side) : null
    out.push(axis === 'x'
      ? { x1: p, y1: at, x2: q, y2: at, value: Math.abs(q - p), ...(edge !== null && { reach: [q, at, q, edge] }) }
      : { x1: at, y1: p, x2: at, y2: q, value: Math.abs(q - p), ...(edge !== null && { reach: [at, q, edge, q] }) })
  }
  if (apart) return out
  const cx = (a.left + a.right) / 2, cy = (a.top + a.bottom) / 2
  return [
    { x1: b.left, y1: cy, x2: a.left, y2: cy }, { x1: a.right, y1: cy, x2: b.right, y2: cy },
    { x1: cx, y1: b.top, x2: cx, y2: a.top }, { x1: cx, y1: a.bottom, x2: cx, y2: b.bottom }
  ].map((m) => ({ ...m, value: Math.abs(m.x2 - m.x1 + m.y2 - m.y1) })).filter((m) => m.value > same)
}
