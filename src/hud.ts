import { create } from 'zustand'

// Live readouts for the status bar
export const useHud = create<{ x: number; y: number; zoom: number }>(() => ({ x: 0, y: 0, zoom: 1 }))
