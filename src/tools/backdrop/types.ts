export const ratios = [
  ['Square', '1:1', 1080, 1080],
  ['X / Twitter post', '16:9', 1600, 900],
  ['Story / TikTok', '9:16', 1080, 1920],
  ['LinkedIn / OG', '1.91:1', 1200, 630]
] as const

import type { Background } from '../shared/paint'
import { defaultAura, shuffleAura } from '../../aura'

export type Frame = 'none' | 'mac-dark' | 'mac-light' | 'glass'
export type Shadow = 'none' | 'soft' | 'strong'
export type Corner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
export type LayerId = 'headline' | 'watermark'

// x and y are the manual offset from the preset spot, as a fraction of the canvas, so they survive size changes.
interface Placed { enabled: boolean; text: string; color: string; size: number; x: number; y: number; rotation: number }
export interface Headline extends Placed { subtitle: string; position: 'top' | 'center' | 'bottom'; shadow: Shadow; weight: 500 | 700 | 800; spacing: number }
export interface Watermark extends Placed { opacity: number; corner: Corner } // opacity in percent

export interface BackdropState extends Background {
  width: number; height: number
  scale: number; radius: number; shadow: number; frame: Frame // the screenshot layer
  headline: Headline
  watermark: Watermark
}

export const initial: BackdropState = {
  width: 1600, height: 900,
  mode: 'mesh', colors: ['#064e3b', '#10b981', '#a7f3d0'], third: true, angle: 135, grain: 6,
  scale: 75, radius: 16, shadow: 50, frame: 'none',
  headline: { enabled: true, text: 'Made with Cloudie', subtitle: '', color: '#ffffff', size: 104, position: 'center', shadow: 'none', weight: 700, spacing: 0, x: 0, y: 0, rotation: 0 },
  watermark: { enabled: false, text: 'Made with Cloudie', color: '#ffffff', opacity: 60, size: 28, corner: 'bottom-right', x: 0, y: 0, rotation: 0 }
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

// A preset half of the time, otherwise neighbouring hues stepping from deep to light.
export function randomLook(mode: Background['mode'], random = Math.random, aura = defaultAura()): Partial<Background> {
  if (mode === 'aura') return { aura: shuffleAura(aura, random) }
  const hsl = (h: number, s: number, l: number) => {
    const f = (n: number) => {
      const k = (n + h / 30) % 12
      const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
      return Math.round(v * 255).toString(16).padStart(2, '0')
    }
    return `#${f(0)}${f(8)}${f(4)}`
  }
  const hue = random() * 360, step = (25 + random() * 45) * (random() < 0.5 ? -1 : 1)
  const generated: [string, string, string] = [
    hsl(hue, 0.7, 0.24), hsl((hue + step + 360) % 360, 0.75, 0.52), hsl((hue + step * 2 + 360) % 360, 0.85, 0.76)
  ]
  const preset = random() < 0.5
  return {
    mode: mode === 'solid' ? 'linear' : mode,
    colors: preset ? presets[Math.floor(random() * presets.length)].colors : generated,
    third: preset || random() < 0.6,
    angle: Math.floor(random() * 361),
    grain: 5 + Math.floor(random() * 16)
  }
}
