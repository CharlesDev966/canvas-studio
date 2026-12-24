import { create } from 'zustand'

export const sizes = [
  ['Instagram post', 1080, 1080], ['App Store screenshot', 1290, 2796], ['Card', 800, 600], ['Portrait post', 1080, 1350], ['Story', 1080, 1920],
  ['Full HD', 1920, 1080], ['HD', 1280, 720], ['Link preview', 1200, 630], ['Business card', 1050, 600], ['A4 at 300 dpi', 2480, 3508]
] as const

export const useBoard = create<{ size: number; grid: boolean }>(() => ({ size: 0, grid: false }))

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
