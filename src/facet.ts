import paper from 'paper'
import Delaunator from 'delaunator'
import Constrainautor from '@kninnug/constrainautor'
import type { Shape } from './store'
import { makeOutline } from './geometry'

export interface Facet {
  density: number; seed: number; light: number; strength: number
  points: number[] // x, y, z per vertex; x and y normalised to the box, z to its shorter side
  tris: number[]
}

// Splits a closed outline into triangles. The shape becomes a path so it can be re-faceted.
export function facetShape(s: Shape, opts: Partial<Facet> = {}): Shape {
  const o = { density: 60, seed: 1, light: 135, strength: 0.7, ...s.facet, ...opts }
  const face = makeOutline(s)
  if (face instanceof paper.Path) face.closed = true
  const outline = (face as any).resolveCrossings() as paper.PathItem
  const rings = (outline instanceof paper.CompoundPath ? outline.children : [outline]) as paper.Path[]
  const area = rings.reduce((a, r) => a + Math.abs(r.area), 0)
  if (area < 1) throw new Error("Outline has no area")
  const b = outline.bounds
  const step = Math.sqrt(area / o.density)
  let seed = o.seed
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647

  const pts: paper.Point[] = [], edges: [number, number][] = []
  for (const ring of rings) {
    const loop: number[] = []
    for (const c of ring.curves) {
      if (c.length < 0.01) continue
      const n = Math.max(c.isStraight() ? 1 : 3, Math.ceil(c.length / step))
      for (let j = 0; j < n; j++) {
        // loops can touch at a crossing, so shared points must be one vertex
        const p = c.getPointAt((c.length * j) / n)
        let k = pts.findIndex((q) => q.isClose(p, 0.01))
        if (k < 0) k = pts.push(p) - 1
        loop.push(k)
      }
    }
    loop.forEach((u, i) => { const v = loop[(i + 1) % loop.length]; if (u !== v) edges.push([u, v]) })
  }
  const boundary = pts.length
  const depth: number[] = []
  for (let y = b.top + step / 2; y < b.bottom; y += step) {
    for (let x = b.left + step / 2; x < b.right; x += step) {
      const p = new paper.Point(x + (random() - 0.5) * step * 0.8, y + (random() - 0.5) * step * 0.8)
      const d = p.getDistance(outline.getNearestPoint(p))
      if (outline.contains(p) && d > step * 0.35) { pts.push(p); depth.push(d) }
    }
  }
  const del = Delaunator.from(pts, (p) => p.x, (p) => p.y)
  new Constrainautor(del).constrainAll(edges)
  const tris: number[] = []
  for (let i = 0; i < del.triangles.length; i += 3) {
    const [u, v, w] = del.triangles.slice(i, i + 3)
    if (outline.contains(pts[u].add(pts[v]).add(pts[w]).divide(3))) tris.push(u, v, w)
  }
  // edges stay flat, the middle rises into a dome with some jitter
  const side = Math.min(b.width, b.height), max = Math.max(1, ...depth)
  const points = pts.flatMap((p, i) => [
    (p.x - b.x) / b.width, (p.y - b.y) / b.height,
    i < boundary ? 0 : (Math.sqrt(depth[i - boundary] / max) * side * 0.35 + random() * step * 0.4) / side
  ])
  const d = outline.pathData
  face.remove(); outline.remove()
  return {
    ...s, type: 'path', d, points: undefined, x: b.x, y: b.y, width: b.width, height: b.height,
    fill: s.gradient?.stops[0]?.color ?? s.fill ?? s.stroke ?? '#8e8e93', stroke: null, gradient: undefined, image: undefined, radius: undefined, facet: { ...o, points, tris }
  }
}

export function facetItem(s: Shape): paper.Item {
  const f = s.facet!, base = new paper.Color(s.fill ?? '#8e8e93')
  const side = Math.min(s.width, s.height)
  // light stays fixed on screen when the shape rotates; elevation is 45°
  const a = ((f.light + s.rotation) * Math.PI) / 180
  const L = [Math.cos(a) * Math.SQRT1_2, -Math.sin(a) * Math.SQRT1_2, Math.SQRT1_2]
  const vert = (i: number) => [s.x + f.points[i * 3] * s.width, s.y + f.points[i * 3 + 1] * s.height, f.points[i * 3 + 2] * side]
  const items: paper.Item[] = []
  for (let i = 0; i < f.tris.length; i += 3) {
    const [p, q, r] = [vert(f.tris[i]), vert(f.tris[i + 1]), vert(f.tris[i + 2])]
    const u = q.map((v, k) => v - p[k]), w = r.map((v, k) => v - p[k])
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    if (n[2] < 0) n = n.map((v) => -v)
    const lambert = (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / (Math.hypot(...n) || 1)
    const t = (lambert - Math.SQRT1_2) * f.strength * 1.6 // flat faces keep the base colour
    const mix = (c: number) => (t > 0 ? c + (1 - c) * Math.min(t, 1) : c * Math.max(0.1, 1 + t))
    const tri = new paper.Path({ segments: [p.slice(0, 2), q.slice(0, 2), r.slice(0, 2)], closed: true })
    tri.fillColor = tri.strokeColor = new paper.Color(mix(base.red), mix(base.green), mix(base.blue))
    tri.strokeWidth = 0.5 // hides seams between neighbours
    items.push(tri)
  }
  return new paper.Group(items)
}
