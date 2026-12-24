import { create } from 'zustand'

export const sizes = [
  ['Square post', 1080, 1080], ['Portrait post', 1080, 1350], ['Story', 1080, 1920],
  ['Full HD', 1920, 1080], ['HD', 1280, 720], ['Link preview', 1200, 630], ['A4 at 300 dpi', 2480, 3508]
] as const

export const useBoard = create<{ size: number; grid: boolean }>(() => ({ size: 0, grid: true }))
