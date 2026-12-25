import { create } from 'zustand'
import { useStore, Shape } from './store'

// name, width, height, ratio group
export const sizes = [
  ['Full HD', 1920, 1080, '16:9'], ['HD', 1280, 720, '16:9'], ['4K', 3840, 2160, '16:9'],
  ['Presentation', 1200, 900, '4:3'], ['Card', 800, 600, '4:3'],
  ['Link preview', 1200, 630, '1.91:1'], ['Business card', 1050, 600, '7:4'], ['A4 landscape, 300 dpi', 3508, 2480, 'A4'],
  ['Instagram post', 1080, 1080, '1:1'], ['Instagram portrait', 1080, 1350, '4:5'], ['Story / Reels / TikTok', 1080, 1920, '9:16'],
  ['App Store screenshot', 1290, 2796, 'App Store'], ['A4 portrait, 300 dpi', 2480, 3508, 'A4']
] as const

export const useBoard = create<{ w: number; h: number; grid: boolean }>(() => ({ w: 1080, h: 1080, grid: false }))

// Layers keep their size and stay centred. History moves too, so undo stays aligned with the page.
export function resizeBoard(width: number, height: number) {
  const clamp = (n: number, old: number) => (Number.isFinite(n) && n > 0 ? Math.round(Math.max(16, Math.min(8000, n))) : old)
  const { w, h } = useBoard.getState(), nw = clamp(width, w), nh = clamp(height, h)
  if (nw === w && nh === h) return
  const move = (list: Shape[]) => list.map((s) =>
    s.locked && s.x === 0 && s.y === 0 && s.width === w && s.height === h
      ? { ...s, width: nw, height: nh } // page background
      : { ...s, x: s.x + (nw - w) / 2, y: s.y + (nh - h) / 2 })
  const snap = (json: string) => JSON.stringify(move(JSON.parse(json)))
  const st = useStore.getState()
  useBoard.setState({ w: nw, h: nh })
  useStore.setState({ shapes: move(st.shapes), past: st.past.map(snap), future: st.future.map(snap) })
}

const read = (key: string) => { try { return localStorage.getItem(`cloudie:${key}`) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(`cloudie:${key}`, value) } catch { /* private mode */ } }

// Interface preferences that survive a reload
export const useView = create<{ wheel: 'zoom' | 'scroll'; bar: boolean }>(() => ({
  wheel: read('wheel') === 'scroll' ? 'scroll' : 'zoom', // what a notched mouse wheel does
  bar: read('bar') !== 'closed' // top bar expanded
}))
useView.subscribe((s, old) => {
  if (s.wheel !== old.wheel) write('wheel', s.wheel)
  if (s.bar !== old.bar) write('bar', s.bar ? 'open' : 'closed')
})
