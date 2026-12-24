import { create } from 'zustand'

export const sizes = [
  ['Instagram post', 1080, 1080], ['App Store screenshot', 1290, 2796], ['Card', 800, 600], ['Portrait post', 1080, 1350], ['Story', 1080, 1920],
  ['Full HD', 1920, 1080], ['HD', 1280, 720], ['Link preview', 1200, 630], ['Business card', 1050, 600], ['A4 at 300 dpi', 2480, 3508]
] as const

export const useBoard = create<{ size: number; grid: boolean }>(() => ({ size: 0, grid: false }))
