export const ratios = [
  ['Square', '1:1', 1080, 1080],
  ['X / Twitter post', '16:9', 1600, 900],
  ['Story / TikTok', '9:16', 1080, 1920],
  ['LinkedIn / OG', '1.91:1', 1200, 630]
] as const

export type Mode = 'solid' | 'linear' | 'mesh'
export type Frame = 'none' | 'mac-dark' | 'mac-light' | 'glass'
export type TextKind = 'off' | 'headline' | 'watermark'

export interface BackdropState {
  width: number; height: number
  mode: Mode
  colors: [string, string, string]; third: boolean; angle: number; grain: number // grain in percent
  scale: number; radius: number; shadow: number; frame: Frame // the screenshot layer
  textKind: TextKind; text: string; textColor: 'white' | 'dark'; textSize: number // px at export size
}

export const initial: BackdropState = {
  width: 1600, height: 900,
  mode: 'mesh', colors: ['#1a2a6c', '#2b86c5', '#7ee8c7'], third: true, angle: 135, grain: 6,
  scale: 75, radius: 16, shadow: 50, frame: 'mac-dark',
  textKind: 'off', text: 'Made with Cloudie', textColor: 'white', textSize: 64
}

export const presets: { name: string; colors: [string, string, string] }[] = [
  { name: 'Sunset Peach', colors: ['#ff5f6d', '#ff9966', '#ffd89b'] },
  { name: 'Ocean Mesh', colors: ['#1a2a6c', '#2b86c5', '#7ee8c7'] },
  { name: 'Midnight Indigo', colors: ['#0f0c29', '#302b63', '#5b4bc4'] },
  { name: 'Emerald Mint', colors: ['#064e3b', '#10b981', '#a7f3d0'] },
  { name: 'Cotton Candy', colors: ['#f9a8d4', '#c4b5fd', '#a5e8ff'] },
  { name: 'Obsidian Dark', colors: ['#050507', '#17171f', '#343446'] },
  { name: 'Royal Violet', colors: ['#41128a', '#8b3dff', '#ff7ac6'] },
  { name: 'Golden Hour', colors: ['#b7410e', '#f59e0b', '#fde68a'] },
  { name: 'Arctic Sky', colors: ['#dbeafe', '#93c5fd', '#f0fdfa'] }
]
