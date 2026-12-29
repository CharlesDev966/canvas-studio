// Editing outlines made of one or more contours (a letter "O" has two)
import paper from 'paper'
import { makeFace, shapeMatrix } from './geometry'
import { N, pathOf, read, relax, convert, insertAt, kindOf, CORNER } from './pen'
import { Sub, limit, radiusOf, roundSub, typeOf, vertex } from './corners'
import { rebase } from './gradient'
import type { Shape } from './store'

export const flat = (subs: Sub[]) => subs.flatMap((s) => s.nodes)
export const unflat = (subs: Sub[], nodes: N[]): Sub[] => {
  let at = 0
  return subs.map((s) => ({ closed: s.closed, nodes: nodes.slice(at, at += s.nodes.length) }))
}
// which contour a flat index belongs to
export function locate(subs: Sub[], index: number) {
  let s = 0, i = index
  while (s < subs.length - 1 && i >= subs[s].nodes.length) i -= subs[s++].nodes.length
  return { s, i }
}
const offset = (subs: Sub[], s: number) => subs.slice(0, s).reduce((a, b) => a + b.nodes.length, 0)

function subsOf(item: paper.Item, extras: (i: number) => number[] | undefined): Sub[] | null {
  const paths = item instanceof paper.CompoundPath ? item.children : [item]
  if (!paths.every((p) => p instanceof paper.Path)) return null
  let k = 0
  return (paths as paper.Path[]).filter((p) => p.segments.length > 1).map((p) => ({
    closed: p.closed,
    nodes: read(p).map((n) => [...n, ...(extras(k++) ?? [])])
  }))
}

const stored = (s: Shape) => (i: number) => s.type === 'pen' && s.nodes ? s.nodes[i]?.slice(6) : s.extras?.[i]

function outlineOf(s: Shape, turned: Shape): Sub[] | null {
  const item = makeFace({ ...turned, aura: undefined }, true)
  const subs = subsOf(item, stored(s))
  item.remove()
  return subs?.length ? subs : null
}

// Editable sharp anchors of any vector shape, with rotation and shear baked in
export function toSubs(s: Shape): Sub[] | null {
  if (!['pen', 'path', 'rectangle', 'ellipse'].includes(s.type) || s.iso || s.extrude || s.facet) return null
  return outlineOf(s, s)
}

// The same anchors before rotation, shear and isometry: corner radii are measured here
export const boxSubs = (s: Shape) => outlineOf(s, { ...s, rotation: 0, shear: undefined, iso: undefined })

const strokeDefaults = (s: Shape) => ({
  cap: s.cap ?? (s.type === 'pen' ? 'round' as const : 'butt' as const),
  join: s.join ?? (s.type === 'pen' ? 'round' as const : 'miter' as const)
})

// Stores contours back on a shape, relative to their box so that resizing still works
function pack(subs: Sub[], s: Shape): Partial<Shape> {
  const paths = subs.map((x) => pathOf(x.nodes, x.closed))
  const compound = new paper.CompoundPath({ children: paths })
  const b = compound.bounds.clone(), w = b.width || 1, h = b.height || 1
  const base = { x: b.x, y: b.y, width: b.width, height: b.height, radius: undefined, points: undefined, ...strokeDefaults(s) }
  let out: Partial<Shape>
  if (subs.length === 1) out = {
    ...base, type: 'pen', closed: subs[0].closed, d: undefined, extras: undefined,
    nodes: subs[0].nodes.map((n) => [(n[0] - b.x) / w, (n[1] - b.y) / h, n[2] / w, n[3] / h, n[4] / w, n[5] / h, ...n.slice(6)])
  }
  else out = {
    ...base, type: 'path', d: compound.pathData, nodes: undefined, closed: undefined,
    fillRule: s.type === 'path' ? s.fillRule : 'nonzero', // a path with none set is even-odd
    extras: flat(subs).map((n) => n.slice(6))
  }
  compound.remove()
  return out
}

// After node edits: the outline is in canvas space, so rotation and shear are now part of it
export const rewrite = (s: Shape, subs: Sub[]): Shape => rebase(s, { ...s, ...pack(subs, s), rotation: 0, shear: undefined })

// After rebuilding the outline before rotation: keep the shape's transform and put it where it was
function replaceBox(s: Shape, subs: Sub[]): Shape {
  const next = { ...s, ...pack(subs, s) }
  const centre = shapeMatrix(s).transform(new paper.Point(next.x + next.width / 2, next.y + next.height / 2))
  return rebase(s, { ...next, x: centre.x - next.width / 2, y: centre.y - next.height / 2 })
}

// ---- live corners ----

export const canCorner = (s: Shape) => ['pen', 'path', 'rectangle'].includes(s.type) && !s.facet

// Sharp corners with their settings; a rectangle's old uniform radius counts as four live corners
export function cornersOf(s: Shape) {
  const subs = boxSubs({ ...s, radius: undefined })
  if (!subs) return null
  if (s.type === 'rectangle' && s.radius) subs[0].nodes = subs[0].nodes.map((n) => [...n.slice(0, 6), -1, s.radius!, 0])
  let index = 0
  const list = subs.flatMap((sub) => sub.nodes.map((n, i) => {
    const v = vertex(sub, i), at = index++
    return v ? { index: at, ...v, r: radiusOf(n), type: typeOf(n) } : null
  })).filter((c) => !!c)
  return { subs, list }
}

// Sets radius and type on the picked corners (all of them when none are picked)
export function setCorners(s: Shape, picks: number[], change: { r?: number; type?: number }): { shape: Shape; full: boolean } {
  const found = cornersOf(s)
  if (!found) return { shape: s, full: false }
  const { subs, list } = found
  const targets = picks.length ? list.filter((c) => picks.includes(c.index)) : list
  const nodes = flat(subs).map((n) => [...n])
  let full = false
  subs.forEach((sub, k) => {
    const start = offset(subs, k), mine = targets.filter((c) => c.index >= start && c.index < start + sub.nodes.length)
    const wanted = new Map(mine.map((c) => [c.index - start, { r: Math.max(0, change.r ?? c.r), type: change.type ?? c.type }]))
    for (const [i, { r, full: stop }] of limit(sub, wanted)) {
      const n = nodes[start + i]
      n[6] ??= -1; n[7] = Math.round(r * 100) / 100; n[8] = wanted.get(i)!.type
      full ||= stop
    }
  })
  const next = unflat(subs, nodes)
  // radii live on the nodes, so the box and the sharp outline stay exactly as they were
  if (s.type === 'path') return { shape: { ...s, extras: flat(next).map((n) => n.slice(6)) }, full }
  const rel = (n: N) => [(n[0] - s.x) / (s.width || 1), (n[1] - s.y) / (s.height || 1), n[2] / (s.width || 1), n[3] / (s.height || 1), n[4] / (s.width || 1), n[5] / (s.height || 1), ...n.slice(6)]
  return { shape: { ...s, ...strokeDefaults(s), type: 'pen', nodes: next[0].nodes.map(rel), closed: next[0].closed, radius: undefined, points: undefined, d: undefined }, full }
}

export const isLive = (s: Shape) => !!(s.radius && s.type === 'rectangle') || !!(s.nodes ?? []).some(radiusOf) || !!s.extras?.some((e) => e[1] > 0)

export function bake(s: Shape): Shape {
  const found = cornersOf(s)
  if (!found) return s
  return replaceBox(s, found.subs.map((sub) => {
    const out = roundSub(sub)
    return { closed: out.closed, nodes: out.nodes.map((n) => n.slice(0, 6)) }
  }))
}

// ---- node actions ----

const clearCorner = (n: N) => n.slice(0, 7)

// Opens the path at each picked node; an open path falls into two contours
export function breakAt(subs: Sub[], picks: number[]) {
  const out = subs.map((s) => ({ closed: s.closed, nodes: s.nodes.map((n) => [...n]) }))
  let broke = false
  for (const index of [...picks].sort((a, b) => b - a)) {
    const { s, i } = locate(out, index), sub = out[s], n = clearCorner(sub.nodes[i])
    if (!sub.closed && (i === 0 || i === sub.nodes.length - 1)) continue
    const start = [n[0], n[1], 0, 0, n[4], n[5]], end = [n[0], n[1], n[2], n[3], 0, 0]
    if (sub.closed) out.splice(s, 1, { closed: false, nodes: [start, ...sub.nodes.slice(i + 1), ...sub.nodes.slice(0, i), end] })
    else out.splice(s, 1, { closed: false, nodes: [...sub.nodes.slice(0, i), end] }, { closed: false, nodes: [start, ...sub.nodes.slice(i + 1)] })
    broke = true
  }
  return broke ? out : null
}

const touched = (subs: Sub[], picks: number[]) => new Set(picks.length ? picks.map((i) => locate(subs, i).s) : subs.map((_, i) => i))

export function closeCurves(subs: Sub[], picks: number[]) {
  const which = touched(subs, picks)
  let changed = false
  const out = subs.map((sub, k) => {
    if (sub.closed || !which.has(k)) return sub
    changed = true
    const nodes = sub.nodes.map((n) => [...n]), a = nodes[0], b = nodes[nodes.length - 1]
    // two ends on the same spot become one node
    if (nodes.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5) { a[2] = b[2]; a[3] = b[3]; nodes.pop() }
    return { closed: true, nodes }
  })
  return changed ? out : null
}

// Refits each stretch between sharp points with as few nodes as keep its shape
export function smoothCurves(subs: Sub[], picks: number[], tolerance = 2.5) {
  const which = touched(subs, picks)
  let changed = false
  const fit = (nodes: N[], closed: boolean) => {
    const path = pathOf(nodes, closed)
    path.flatten(0.25)
    path.simplify(tolerance)
    const out = read(path)
    path.remove()
    return out
  }
  const out = subs.map((sub, k) => {
    if (!which.has(k)) return sub
    const len = sub.nodes.length
    // only a turn of more than 30 degrees is a corner worth keeping
    const sharp = sub.nodes.map((n, i) => i).filter((i) => (vertex(sub, i)?.angle ?? Math.PI) < Math.PI * 5 / 6 || (!sub.closed && (i === 0 || i === len - 1)))
    if (!sharp.length) {
      const next = fit(sub.nodes, sub.closed)
      if (next.length >= len || next.length < 2) return sub
      changed = true
      return { closed: sub.closed, nodes: next }
    }
    const order = sub.closed ? [...sub.nodes.slice(sharp[0]), ...sub.nodes.slice(0, sharp[0]), sub.nodes[sharp[0]]] : sub.nodes
    const stops = sub.closed ? [...sharp.map((i) => i - sharp[0]), len] : sharp
    const nodes: N[] = [[...order[0]]]
    for (let r = 0; r + 1 < stops.length; r++) {
      let run = order.slice(stops[r], stops[r + 1] + 1).map((n) => [...n])
      if (run.length > 2) {
        const next = fit(run, false)
        if (next.length >= 2 && next.length < run.length) {
          changed = true
          run = next
          Object.assign(run[0], order[stops[r]].slice(6), { 0: order[stops[r]][0], 1: order[stops[r]][1] })
        }
      }
      const last = nodes[nodes.length - 1]
      last[4] = run[0][4]; last[5] = run[0][5]
      nodes.push(...run.slice(1, -1), [...run[run.length - 1].slice(0, 6), ...order[stops[r + 1]].slice(6)])
    }
    if (sub.closed) { const end = nodes.pop()!; nodes[0][2] = end[2]; nodes[0][3] = end[3] }
    return { closed: sub.closed, nodes }
  })
  return changed ? out : null
}

export function convertNodes(subs: Sub[], picks: number[], kind: number): Sub[] {
  return subs.map((sub, s) => {
    const start = offset(subs, s), mine = picks.filter((i) => i >= start && i < start + sub.nodes.length).map((i) => i - start)
    return mine.length ? { closed: sub.closed, nodes: convert(sub.nodes, sub.closed, mine, kind) } : sub
  })
}

export const relaxAll = (subs: Sub[]) => subs.map((s) => ({ closed: s.closed, nodes: relax(s.nodes, s.closed) }))
export const isCornerNode = (n: N) => kindOf(n) === CORNER

export function deleteNodes(subs: Sub[], picks: number[]) {
  const gone = new Set(picks)
  let k = 0
  const out = subs.map((s) => ({ closed: s.closed, nodes: s.nodes.filter(() => !gone.has(k++)) })).filter((s) => s.nodes.length > 1)
  return out.length ? relaxAll(out) : null
}

// A node halfway along every segment between picked nodes (every segment when none are picked)
export function insertBetween(subs: Sub[], picks: number[]) {
  const chosen: number[] = []
  let added = 0
  const out = subs.map((sub, s) => {
    const len = sub.nodes.length, start = offset(subs, s)
    const starts = Array.from({ length: sub.closed ? len : len - 1 }, (_, i) => i)
      .filter((i) => !picks.length || (picks.includes(start + i) && picks.includes(start + (i + 1) % len)))
    const path = pathOf(sub.nodes, sub.closed)
    ;[...starts].reverse().forEach((i) => path.curves[i].divideAtTime(0.5))
    const order: (number | null)[] = sub.nodes.flatMap((_, i) => (starts.includes(i) ? [i, null] : [i]))
    const nodes = read(path).map((n, k) => order[k] === null ? n : [...n, ...sub.nodes[order[k]!].slice(6)])
    path.remove()
    order.forEach((o, k) => { if (o === null) chosen.push(start + added + k) })
    added += starts.length
    return { closed: sub.closed, nodes }
  })
  return added ? { subs: out, picks: chosen } : null
}

// The closest curve to a point, across all contours
export function nearestCurve(subs: Sub[], p: paper.Point) {
  let best: { sub: number; index: number; time: number; distance: number } | null = null
  subs.forEach((sub, s) => {
    const path = pathOf(sub.nodes, sub.closed), loc = path.getNearestLocation(p)
    if (loc) {
      const distance = loc.point.getDistance(p)
      if (!best || distance < best.distance) best = { sub: s, index: loc.curve.index, time: loc.time, distance }
    }
    path.remove()
  })
  return best as { sub: number; index: number; time: number; distance: number } | null
}

export function addNodeAt(subs: Sub[], p: paper.Point, reach: number) {
  const near = nearestCurve(subs, p)
  if (!near || near.distance >= reach) return null
  const added = insertAt(subs[near.sub].nodes, subs[near.sub].closed, p, reach)
  if (!added) return null
  return { subs: subs.map((s, k) => k === near.sub ? { closed: s.closed, nodes: added.nodes } : s), index: offset(subs, near.sub) + added.index }
}
