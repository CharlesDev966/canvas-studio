import paper from 'paper'
import type { N } from './pen'

// A node is [x, y, inX, inY, outX, outY, kind, radius, cornerType]. A corner is live
// while radius > 0: the sharp vertex is stored and the shape is worked out when drawn.
export interface Sub { nodes: N[]; closed: boolean }
export const cornerTypes = ['Rounded', 'Straight / Chamfer', 'Concave', 'Cutout'] as const
export const ROUND = 0, CHAMFER = 1, CONCAVE = 2, CUTOUT = 3

export const radiusOf = (n: N) => n[7] > 0 ? n[7] : 0
export const typeOf = (n: N) => n[8] > 0 ? n[8] : ROUND

type Cubic = [paper.Point, paper.Point, paper.Point, paper.Point]
const pt = (x: number, y: number) => new paper.Point(x, y)
const cubicOf = (a: N, b: N): Cubic => [pt(a[0], a[1]), pt(a[0] + a[4], a[1] + a[5]), pt(b[0] + b[2], b[1] + b[3]), pt(b[0], b[1])]
const curveOf = (c: Cubic) => new paper.Curve(c[0], c[1].subtract(c[0]), c[2].subtract(c[3]), c[3])
const mix = (a: paper.Point, b: paper.Point, t: number) => a.add(b.subtract(a).multiply(t))

function split(c: Cubic, t: number): [Cubic, Cubic] {
  const a = mix(c[0], c[1], t), b = mix(c[1], c[2], t), d = mix(c[2], c[3], t)
  const e = mix(a, b, t), f = mix(b, d, t), g = mix(e, f, t)
  return [[c[0], a, e, g], [g, f, d, c[3]]]
}

// Directions leaving the vertex along each side, and the angle between them
export function vertex(sub: Sub, i: number) {
  const len = sub.nodes.length
  if (!sub.closed && (i === 0 || i === len - 1)) return null
  const n = sub.nodes[i], prev = sub.nodes[(i + len - 1) % len], next = sub.nodes[(i + 1) % len]
  const at = pt(n[0], n[1])
  const first = (points: paper.Point[]) => points.map((p) => p.subtract(at)).find((v) => v.length > 1e-6)?.normalize()
  const u1 = first([cubicOf(prev, n)[2], cubicOf(prev, n)[1], cubicOf(prev, n)[0]])
  const u2 = first([cubicOf(n, next)[1], cubicOf(n, next)[2], cubicOf(n, next)[3]])
  if (!u1 || !u2) return null
  const angle = Math.acos(Math.max(-1, Math.min(1, u1.dot(u2))))
  if (angle > Math.PI - 0.09 || angle < 0.02) return null // not a sharp corner
  return { at, u1, u2, angle, bisector: u1.add(u2).normalize() }
}

// How far along each side a corner of this radius starts
const reach = (r: number, type: number, angle: number) => type === ROUND ? r / Math.tan(angle / 2) : r
const unreach = (d: number, type: number, angle: number) => type === ROUND ? d * Math.tan(angle / 2) : d

const sides = (sub: Sub) => {
  const len = sub.nodes.length
  return Array.from({ length: sub.closed ? len : len - 1 }, (_, i) => {
    const j = (i + 1) % len
    return { i, j, length: curveOf(cubicOf(sub.nodes[i], sub.nodes[j])).length }
  })
}

// Distances for every corner, shrunk so that neighbours never cross
function distances(sub: Sub) {
  const want = sub.nodes.map((n, i) => {
    const v = radiusOf(n) ? vertex(sub, i) : null
    return v ? reach(radiusOf(n), typeOf(n), v.angle) : 0
  })
  const out = [...want]
  for (const { i, j, length } of sides(sub)) {
    const sum = want[i] + want[j]
    if (sum > length) {
      out[i] = Math.min(out[i], want[i] * length / sum)
      out[j] = Math.min(out[j], want[j] * length / sum)
    }
  }
  return out
}

// The radius each picked corner may really take: it stops where an unpicked neighbour begins
export function limit(sub: Sub, picks: Map<number, { r: number; type: number }>) {
  const current = distances(sub), want = new Map<number, number>()
  for (const [i, { r, type }] of picks) {
    const v = vertex(sub, i)
    if (v) want.set(i, reach(r, type, v.angle))
  }
  const out = new Map(want)
  for (const { i, j, length } of sides(sub)) {
    for (const [a, b] of [[i, j], [j, i]]) {
      if (!want.has(a)) continue
      const mine = want.get(a)!, theirs = want.has(b) ? want.get(b)! : current[b]
      if (mine + theirs <= length) continue
      const room = want.has(b) ? length * mine / (mine + theirs) : Math.max(0, length - theirs)
      out.set(a, Math.min(out.get(a)!, room))
    }
  }
  return new Map([...out].map(([i, d]) => [i, { r: unreach(d, picks.get(i)!.type, vertex(sub, i)!.angle), full: d < want.get(i)! - 1e-6 }]))
}

// The visible outline: every live corner replaced by real Bezier nodes
export function roundSub(sub: Sub): Sub {
  if (!sub.nodes.some(radiusOf)) return sub
  const d = distances(sub), len = sub.nodes.length
  const parts = sides(sub).map(({ i, j, length }) => {
    let c = cubicOf(sub.nodes[i], sub.nodes[j])
    const curve = curveOf(c)
    const from = d[i] ? curve.getTimeAt(Math.min(d[i], length)) ?? 1 : 0
    const to = d[j] ? curve.getTimeAt(Math.max(0, length - d[j])) ?? 0 : 1
    if (to < 1) c = split(c, to)[0]
    if (from > 0) c = split(c, to > 0 ? Math.min(1, from / to) : 0)[1]
    return c
  })
  const node = (p: paper.Point, hin: paper.Point | null, hout: paper.Point | null): N =>
    [p.x, p.y, hin ? hin.x - p.x : 0, hin ? hin.y - p.y : 0, hout ? hout.x - p.x : 0, hout ? hout.y - p.y : 0]
  const out: N[] = []
  sub.nodes.forEach((n, i) => {
    const before = sub.closed || i > 0 ? parts[(i + parts.length - 1) % parts.length] : null
    const after = sub.closed || i < len - 1 ? parts[i] : null
    const v = d[i] ? vertex(sub, i) : null
    if (!v || !before || !after) {
      out.push(node(pt(n[0], n[1]), before && before[2], after && after[1]))
      return
    }
    const a = before[3], b = after[0], type = typeOf(n)
    // travel directions into the first point and out of the second
    const t1 = [before[2], before[1], before[0]].map((p) => a.subtract(p)).find((x) => x.length > 1e-6)?.normalize() ?? v.u1.multiply(-1)
    const t2 = [after[1], after[2], after[3]].map((p) => p.subtract(b)).find((x) => x.length > 1e-6)?.normalize() ?? v.u2
    let outA: paper.Point | null = null, inB: paper.Point | null = null
    if (type === ROUND) {
      const sweep = Math.acos(Math.max(-1, Math.min(1, t1.dot(t2))))
      const h = 4 / 3 * Math.tan(sweep / 4) * a.getDistance(b) / (2 * Math.sin(sweep / 2) || 1)
      outA = a.add(t1.multiply(h)); inB = b.subtract(t2.multiply(h))
    } else if (type === CONCAVE) {
      // an arc centred on the vertex, so it leaves each side at a right angle
      const h = 4 / 3 * Math.tan(v.angle / 4) * d[i]
      outA = a.add(v.u2.subtract(v.u1.multiply(v.u1.dot(v.u2))).normalize(h))
      inB = b.add(v.u1.subtract(v.u2.multiply(v.u1.dot(v.u2))).normalize(h))
    }
    out.push(node(a, before[2], outA))
    if (type === CUTOUT) out.push(node(a.add(b).subtract(v.at), null, null))
    out.push(node(b, inB, after[1]))
  })
  // corners that meet in the middle of a side share one node
  const clean: N[] = []
  for (const n of out) {
    const last = clean[clean.length - 1]
    if (last && Math.hypot(n[0] - last[0], n[1] - last[1]) < 1e-3) { last[4] = n[4]; last[5] = n[5] }
    else clean.push(n)
  }
  const first = clean[0], last = clean[clean.length - 1]
  if (sub.closed && clean.length > 2 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-3) { first[2] = last[2]; first[3] = last[3]; clean.pop() }
  return { nodes: clean, closed: sub.closed }
}
