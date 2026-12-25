import { create } from 'zustand'

import type { Facet } from './facet'

export type Tool = 'select' | 'frame' | 'rectangle' | 'ellipse' | 'pen' | 'text' | 'facet'
export interface Stop { offset: number; color: string; opacity: number }
export interface Gradient { type: 'linear' | 'radial'; angle: number; stops: Stop[] }
export interface TextStyle { fontFamily: string; fontSize: number; fontWeight: number; letterSpacing: number; align: 'left' | 'center' | 'right' }
export type Plane = 'top' | 'left' | 'right'
export type Point = { x: number; y: number }
export interface Shape {
  id: string; type: Exclude<Tool, 'select' | 'facet'> | 'path' | 'image'; name: string
  x: number; y: number; width: number; height: number; rotation: number
  fill: string | null; stroke: string | null; strokeWidth: number
  points?: Point[] // pen only, normalised 0..1 within the box
  text?: string
  style?: TextStyle
  radius?: number // rectangle corners
  gradient?: Gradient // replaces fill when set
  image?: string // asset id, cover-fitted and clipped to the outline
  parent?: string // id of the frame that clips this shape
  group?: string
  d?: string // boolean result, fitted to the box when drawn
  hidden?: boolean
  facet?: Facet
  iso?: Plane
  extrude?: { depth: number; count: number; angle: number } // angle in screen degrees, 90 = down
}
interface State {
  tool: Tool; shapes: Shape[]; selected: string[]; snap: boolean
  past: string[]; future: string[] // JSON snapshots of shapes
  setTool: (tool: Tool) => void
  select: (ids: string[]) => void
  toggleSnap: () => void
  live: (shapes: Shape[]) => void // no history, used mid-gesture
  commit: (before: string) => void
  edit: (fn: (shapes: Shape[]) => Shape[], mergeKey?: string) => void
  undo: () => void
  redo: () => void
}
let last = { key: '', at: 0 }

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
    tool: 'select', shapes: [], selected: [], snap: true, past: [], future: [],
    setTool: (tool) => set({ tool }),
    select: (selected) => set({ selected }),
    toggleSnap: () => set((s) => ({ snap: !s.snap })),
    live: (shapes) => set({ shapes }),
    commit,
    edit: (fn, key = '') => {
      const before = JSON.stringify(get().shapes), now = Date.now()
      const merge = key && key === last.key && now - last.at < 800
      last = { key, at: now }
      set((s) => ({ shapes: fn(s.shapes) }))
      if (!merge) commit(before)
    },
    undo: () => travel('past', 'future'),
    redo: () => travel('future', 'past')
  }
})
