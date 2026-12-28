import paper from 'paper'
import { create } from 'zustand'
import { shapeMatrix } from './geometry'
import type { Gradient, Point, Shape } from './store'

// A gradient is the shape's fill (offset 0), any interior `mid` stops, then `to` (offset 1).
export type StopKey = 'from' | 'to' | number // a number indexes gradient.mid
export interface Stop { key: StopKey; color: string; alpha: number; at: number }

// The stop picked on canvas, shared with the context bar and inspector
export const useGradient = create<{ id: string; stop: StopKey | null }>(() => ({ id: '', stop: null }))

export const canGradient = (s: Shape) => s.type !== 'image' && !s.facet && !(s.aura && s.fill)
export const hasGradient = (s: Shape) => canGradient(s) && !!s.fill && !!s.gradient

export const stopsOf = (s: Shape): Stop[] => {
  const g = s.gradient!
  return [
    { key: 'from', color: s.fill!, alpha: g.alpha ?? 1, at: 0 },
    ...(g.mid ?? []).map((m, i): Stop => ({ key: i, color: m.color, alpha: m.alpha ?? 1, at: m.at })),
    { key: 'to', color: g.to, alpha: g.toAlpha ?? 1, at: 1 }
  ]
}

export const paint = (color: string, alpha: number) => {
  const c = new paper.Color(color)
  c.alpha = alpha
  return c
}

// The line in box units: 0..1 across the unrotated box
export const lineOf = (s: Shape): { from: Point; end: Point } => ({
  from: s.gradient?.from ?? (s.gradient?.radial ? { x: 0.5, y: 0.5 } : { x: 0, y: 0.5 }),
  end: s.gradient?.end ?? { x: 1, y: 0.5 }
})

const boxPoint = (s: Shape, n: Point) => new paper.Point(s.x + n.x * Math.max(s.width, 0.1), s.y + n.y * Math.max(s.height, 0.1))
export const toWorld = (s: Shape, n: Point) => shapeMatrix(s).transform(boxPoint(s, n))
export const fromWorld = (s: Shape, p: paper.Point): Point => {
  const q = shapeMatrix(s).inverted().transform(p)
  return { x: (q.x - s.x) / Math.max(s.width, 0.1), y: (q.y - s.y) / Math.max(s.height, 0.1) }
}

// Where the pointer falls along the line, 0..1. Measured in the box, so it matches the painted bands.
export function offsetAt(s: Shape, p: paper.Point) {
  const { from, end } = lineOf(s)
  const a = boxPoint(s, from), d = boxPoint(s, end).subtract(a), q = boxPoint(s, fromWorld(s, p)).subtract(a)
  return Math.max(0, Math.min(1, q.dot(d) / (d.dot(d) || 1)))
}

const leaves = (item: paper.Item) => item instanceof paper.Group ? item.children : [item]

const ramp = (s: Shape, origin: paper.Point, destination: paper.Point) => new paper.Color({
  gradient: { stops: stopsOf(s).sort((x, y) => x.at - y.at).map((t) => [paint(t.color, t.alpha), t.at]), radial: s.gradient!.radial },
  origin, destination
} as any)

// Call before the shape's rotation is applied. Paths carry the gradient through later
// transforms; PointText does not, so its line is remembered in the text's local space.
export function fillGradient(item: paper.Item, s: Shape) {
  const { from, end } = lineOf(s), a = boxPoint(s, from), b = boxPoint(s, end), d = b.subtract(a)
  for (const leaf of leaves(item)) {
    if (!(leaf instanceof paper.PointText)) { leaf.fillColor = ramp(s, a, b); continue }
    const m = leaf.matrix, origin = m.inverted().transform(a)
    let destination: paper.Point
    if (s.gradient!.radial) {
      destination = origin.add(new paper.Point(d.length / (Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1), 0))
    } else {
      // keep the colour bands square to the line even when the letters are stretched
      const w = new paper.Point(m.a * d.x + m.b * d.y, m.c * d.x + m.d * d.y)
      destination = origin.add(w.multiply(d.dot(d) / (w.dot(w) || 1)))
    }
    leaf.data.ramp = [origin, destination]
  }
}

// After rotation, shear and isometry: move each text gradient along with its letters
export function settleGradient(item: paper.Item, s: Shape) {
  for (const leaf of leaves(item)) {
    if (!(leaf instanceof paper.PointText) || !leaf.data.ramp) continue
    const [o, d] = leaf.data.ramp as paper.Point[]
    leaf.fillColor = ramp(s, leaf.matrix.transform(o), leaf.matrix.transform(d))
  }
}

// Paper writes SVG text in its own shifted space, so gradients on text are restated there
export function localiseTextGradients(group: paper.Item) {
  for (const t of group.getItems({ class: paper.PointText })) {
    const c = t.fillColor as any
    if (!c?.gradient) continue
    const m = t.matrix, linear = new paper.Matrix(m.a, m.b, m.c, m.d, 0, 0).inverted()
    const origin = linear.transform(c.origin), destination = linear.transform(c.destination)
    t.fillColor = new paper.Color({ gradient: c.gradient, origin, destination } as any)
  }
}

export function setStop(s: Shape, key: StopKey, change: Partial<Pick<Stop, 'color' | 'alpha' | 'at'>>): Partial<Shape> {
  const g = s.gradient!, { color, alpha, at } = change
  if (key === 'from') return { ...(color && { fill: color }), gradient: { ...g, ...(alpha !== undefined && { alpha }) } }
  if (key === 'to') return { gradient: { ...g, ...(color && { to: color }), ...(alpha !== undefined && { toAlpha: alpha }) } }
  return { gradient: { ...g, mid: (g.mid ?? []).map((m, i) => i !== key ? m : {
    ...m, ...(color && { color }), ...(alpha !== undefined && { alpha }), ...(at !== undefined && { at: Math.max(0, Math.min(1, at)) })
  }) } }
}

const hex = (c: paper.Color) => c.toCSS(true)

// A new stop takes the colour already showing at that spot
export function addStop(s: Shape, at: number): { patch: Partial<Shape>; key: number } {
  const list = stopsOf(s).sort((a, b) => a.at - b.at)
  const i = Math.max(1, list.findIndex((t) => t.at >= at)), a = list[i - 1], b = list[i]
  const k = b.at > a.at ? (at - a.at) / (b.at - a.at) : 0
  const x = new paper.Color(a.color), y = new paper.Color(b.color), mix = (p: number, q: number) => p + (q - p) * k
  const stop = { color: hex(new paper.Color(mix(x.red, y.red), mix(x.green, y.green), mix(x.blue, y.blue))), at, alpha: mix(a.alpha, b.alpha) }
  const mid = s.gradient!.mid ?? []
  return { patch: { gradient: { ...s.gradient!, mid: [...mid, stop] } }, key: mid.length }
}

export const removeStop = (s: Shape, key: number): Partial<Shape> =>
  ({ gradient: { ...s.gradient!, mid: (s.gradient!.mid ?? []).filter((_, i) => i !== key) } })

export function reverse(s: Shape): Partial<Shape> {
  const g = s.gradient!
  return { fill: g.to, gradient: { ...g, to: s.fill!, alpha: g.toAlpha, toAlpha: g.alpha, mid: g.mid?.map((m) => ({ ...m, at: 1 - m.at })) } }
}

export const newGradient = (s: Shape, radial = false): Gradient =>
  s.gradient ? { ...s.gradient, radial } : { radial, to: (s.fill ?? '').toLowerCase() === '#ffffff' ? '#1c1c1e' : '#ffffff' }

// When a shape's box is rebuilt (node edits, outlining) keep the gradient where it was on screen
export function rebase(old: Shape, next: Shape): Shape {
  if (!old.gradient) return next
  const { from, end } = lineOf(old)
  return { ...next, gradient: { ...old.gradient, from: fromWorld(next, toWorld(old, from)), end: fromWorld(next, toWorld(old, end)) } }
}
