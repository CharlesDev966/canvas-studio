import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useStore } from '../store'
import { useBoard } from '../board'
import { boundsOf, withKids } from '../geometry'

export const formats = ['PNG', 'WebP', 'SVG', 'GIF'] as const
export interface Output { format: (typeof formats)[number]; scale: number; width?: number }
export interface Slice { id: string; name: string; x: number; y: number; w: number; h: number; shapeIds?: string[]; outputs: Output[]; off?: boolean }
const first: Output[] = [{ format: 'PNG', scale: 1 }]
export const ARTBOARD = 'artboard'

export const useSlices = create(persist(() => ({
  persona: 'design' as 'design' | 'export', tool: 'slice' as 'slice' | 'move', active: ARTBOARD,
  slices: [] as Slice[], board: { outputs: first, off: true },
  background: false, outlines: false, fps: 4, seconds: 2, loops: 0
}), { name: 'canvas-studio-slices', partialize: ({ persona, tool, ...rest }) => rest }))

// object slices follow their layers; the artboard is always the first slice
export function allSlices(): Slice[] {
  const { slices, board } = useSlices.getState(), { w, h } = useBoard.getState(), { shapes } = useStore.getState()
  return [{ id: ARTBOARD, name: 'Artboard', x: 0, y: 0, w, h, ...board }, ...slices.flatMap((s) => {
    if (!s.shapeIds) return [s]
    const boxes = shapes.filter((i) => s.shapeIds!.includes(i.id)).map((i) => boundsOf(i))
    if (!boxes.length) return []
    const b = boxes.reduce((a, c) => a.unite(c))
    return [{ ...s, x: b.x, y: b.y, w: b.width, h: b.height }]
  })]
}
export const update = (id: string, change: Partial<Slice>) => useSlices.setState((s) => id === ARTBOARD
  ? { board: { ...s.board, ...change } as typeof s.board }
  : { slices: s.slices.map((i) => i.id === id ? { ...i, ...change } : i) })
export function addSlice(box: { x: number; y: number; w: number; h: number }, name?: string, shapeIds?: string[]) {
  const id = crypto.randomUUID()
  useSlices.setState((s) => ({ active: id, slices: [...s.slices, { id, name: name ?? `Slice ${s.slices.length + 1}`, ...box, shapeIds, outputs: first }] }))
}
export const sliceLayers = (ids: string[], name: string) => addSlice({ x: 0, y: 0, w: 1, h: 1 }, name, withKids(useStore.getState().shapes, ids))
