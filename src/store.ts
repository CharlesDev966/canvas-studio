import { create } from 'zustand'

import type { Facet } from './facet'
import type { Aura } from './aura'

export type Tool = 'select' | 'rectangle' | 'ellipse' | 'pen' | 'text' | 'facet' | 'frame' | 'pencil' | 'node' | 'gradient' | 'corner'
export type Plane = 'top' | 'left' | 'right'
export type Point = { x: number; y: number }
export interface Gradient {
  radial: boolean; to: string
  mid?: { color: string; at: number; alpha?: number }[]
  alpha?: number; toAlpha?: number // opacity of the first and last stops
  from?: Point; end?: Point // the gradient line, 0..1 across the box
}
export interface Shape {
  id: string; type: Exclude<Tool, 'select' | 'facet' | 'pencil' | 'node' | 'gradient' | 'corner'> | 'path' | 'image'; name: string
  x: number; y: number; width: number; height: number; rotation: number
  fill: string | null; stroke: string | null; strokeWidth: number
  points?: Point[] // pen only, normalised 0..1 within the box
  text?: string
  d?: string // several contours or a boolean result, fitted to the box when drawn
  extras?: number[][] // per node of d: kind, corner radius, corner type
  compound?: 'Unite' | 'Subtract' | 'Intersect' | 'Exclude' // members of a group combined when drawn
  hidden?: boolean
  group?: string
  radius?: number
  fillRule?: 'nonzero' // glyph outlines overlap, so even-odd would punch holes
  aura?: Aura // replaces the flat or gradient fill while fill is set
  gradient?: Gradient
  symbol?: { id: string; part: number } // layers sharing both are linked
  onPath?: { d: string; w: number; h: number; start: number; end: number; flip?: boolean } // d is relative to the box
  baseline?: number
  shear?: number // horizontal skew in degrees
  lineHeight?: number
  locked?: boolean
  scene?: import('./tools/object3d/scene').Scene3D // re-editable 3D layer
  original?: string // image key from before background removal
  blur?: number
  shadowColor?: string; shadowAlpha?: number; shadowX?: number; shadowY?: number
  glow?: { radius: number; intensity: number; color: string }
  soft?: number // export only: blur to be written as an SVG filter
  clipTo?: string // id of the layer this one is clipped inside
  shadow?: number
  opacity?: number
  blend?: string
  tiltX?: number
  tiltY?: number
  nodes?: number[][] // bezier anchors, relative to the box
  closed?: boolean
  cap?: 'butt' | 'round' | 'square'
  join?: 'miter' | 'round' | 'bevel'
  size?: number
  align?: 'left' | 'center' | 'right'
  spacing?: number // letter spacing in px at the 24px base size
  font?: string
  image?: string // key into the image cache, so undo history stays small
  mask?: Shape // relative to the image box
  weight?: number
  facet?: Facet
  iso?: Plane
  extrude?: { depth: number; count: number; angle: number } // angle in screen degrees, 90 = down
}
interface State {
  sync: boolean
  jump: (index: number) => void
  tool: Tool; shapes: Shape[]; selected: string[]; snap: boolean
  past: string[]; future: string[] // JSON snapshots of shapes
  setTool: (tool: Tool) => void
  gesture: string | null // drawing as it was when a scrub began
  begin: () => void // everything until end() is one undo step
  end: () => void
  select: (ids: string[]) => void
  toggleSnap: () => void
  live: (shapes: Shape[]) => void // no history, used mid-gesture
  commit: (before: string) => void
  edit: (fn: (shapes: Shape[]) => Shape[], mergeKey?: string) => void
  undo: () => void
  redo: () => void
}
let last = { key: '', at: 0 }

// Carries a change inside a symbol to its linked copies, leaving each copy's place and scale alone
const placement = new Set(['id', 'name', 'x', 'y', 'width', 'height', 'rotation', 'shear', 'tiltX', 'tiltY', 'group', 'symbol', 'locked', 'hidden', 'clipTo'])
const form = ['d', 'points', 'nodes', 'extras', 'text', 'size', 'spacing', 'lineHeight']
function linked(prev: Shape[], next: Shape[]): Shape[] {
  const old = new Map(prev.map((s) => [s.id, s]))
  let out = next
  for (const s of next) {
    const was = old.get(s.id)
    if (!s.symbol || !was || was === s || !was.symbol) continue
    const keys = [...new Set([...Object.keys(s), ...Object.keys(was)])].filter((k) => !placement.has(k) && JSON.stringify((s as any)[k]) !== JSON.stringify((was as any)[k]))
    if (!keys.length) continue
    out = out.map((o) => {
      if (o.id === s.id || o.symbol?.id !== s.symbol!.id || o.symbol.part !== s.symbol!.part) return o
      const copy: any = { ...o }
      for (const k of keys) copy[k] = (s as any)[k]
      if (keys.some((k) => form.includes(k))) {
        const kx = o.width / (was.width || 1), ky = o.height / (was.height || 1)
        Object.assign(copy, { x: o.x + (s.x - was.x) * kx, y: o.y + (s.y - was.y) * ky, width: s.width * kx, height: s.height * ky })
      }
      return copy
    })
  }
  return out
}

export const useStore = create<State>((set, get) => {
  const travel = (from: 'past' | 'future', to: 'past' | 'future') => {
    const s = get(), snap = s[from].at(-1)
    if (snap === undefined) return
    const shapes: Shape[] = JSON.parse(snap)
    last.key = ''
    set({
      shapes, [from]: s[from].slice(0, -1), [to]: [...s[to], JSON.stringify(s.shapes)],
      selected: s.selected.filter((id) => shapes.some((i) => i.id === id))
    } as Partial<State>)
  }
  const commit = (before: string) => {
    if (before !== JSON.stringify(get().shapes)) set((s) => ({ past: [...s.past.slice(-99), before], future: [] }))
  }
  return {
    sync: true,
    jump: (index) => {
      const s = get()
      if (s.gesture !== null) return
      const all = [...s.past, JSON.stringify(s.shapes), ...[...s.future].reverse()]
      if (index === s.past.length || all[index] === undefined) return
      const shapes: Shape[] = JSON.parse(all[index])
      last.key = ''
      set({ shapes, past: all.slice(0, index), future: all.slice(index + 1).reverse(), selected: s.selected.filter((id) => shapes.some((i) => i.id === id)) })
    },
    tool: 'select', shapes: [], selected: [], snap: false, past: [], future: [], gesture: null,
    begin: () => { if (get().gesture === null) set({ gesture: JSON.stringify(get().shapes) }) },
    end: () => {
      const before = get().gesture
      if (before === null) return
      last.key = ''
      set({ gesture: null })
      commit(before)
    },
    setTool: (tool) => set({ tool }),
    select: (selected) => set({ selected }),
    toggleSnap: () => set((s) => ({ snap: !s.snap })),
    live: (shapes) => set((s) => ({ shapes: s.sync ? linked(s.shapes, shapes) : shapes })),
    commit,
    edit: (fn, key = '') => {
      if (get().gesture !== null) return set((s) => ({ shapes: s.sync ? linked(s.shapes, fn(s.shapes)) : fn(s.shapes) }))
      const before = JSON.stringify(get().shapes), now = Date.now()
      const merge = key && key === last.key && now - last.at < 800
      last = { key, at: now }
      set((s) => ({ shapes: s.sync ? linked(s.shapes, fn(s.shapes)) : fn(s.shapes) }))
      if (!merge) commit(before)
    },
    undo: () => travel('past', 'future'),
    redo: () => travel('future', 'past')
  }
})
