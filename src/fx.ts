import { create } from 'zustand'

export type Mode = 'off' | 'halftone' | 'bayer' | 'floyd'
export interface Fx {
  mode: Mode
  dot: number // halftone cell, in artwork units
  angle: number
  pixel: number // dither cell, in artwork units
  contrast: number
  fg: string
  bg: string
}
// Settings only: shapes are never touched, and these stay out of undo history.
export const useFx = create<Fx>(() => ({
  mode: 'off', dot: 8, angle: 45, pixel: 3, contrast: 1.2, fg: '#1b1f5e', bg: '#f4f1e8'
}))

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

const bayer8 = (() => {
  let m = [[0]]
  while (m.length < 8) {
    const q = (add: number) => m.map((r) => r.map((v) => 4 * v + add))
    const join = (a: number[][], b: number[][]) => a.map((r, i) => [...r, ...b[i]])
    m = [...join(q(0), q(2)), ...join(q(3), q(1))]
  }
  return m.map((r) => r.map((v) => (v + 0.5) / 64))
})()

// scale: output pixels per artwork unit. (ox, oy): where artwork 0,0 lands, so patterns stick to the art.
export function applyFx(src: ImageData, fx: Fx, scale: number, ox: number, oy: number): ImageData {
  const { width: w, height: h, data } = src
  const out = new ImageData(w, h)
  const fg = rgb(fx.fg), bg = rgb(fx.bg)

  // Ink coverage 0..1: darker source means more ink, empty canvas means none.
  const ink = (x: number, y: number) => {
    const px = Math.floor(x), py = Math.floor(y)
    if (px < 0 || py < 0 || px >= w || py >= h) return 0
    const i = (py * w + px) * 4, a = data[i + 3] / 255
    if (!a) return 0
    const dark = 1 - (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
    return a * clamp((dark - 0.5) * fx.contrast + 0.5)
  }
  const paint = (i: number, t: number) => {
    for (let c = 0; c < 3; c++) out.data[i + c] = bg[c] + (fg[c] - bg[c]) * t
    out.data[i + 3] = 255
  }

  if (fx.mode === 'halftone') {
    const cell = Math.max(2, fx.dot * scale)
    const a = (fx.angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
    const radii = new Map<number, number>()
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x + 0.5 - ox, dy = y + 0.5 - oy
        const u = dx * cos + dy * sin, v = dy * cos - dx * sin
        const cu = Math.floor(u / cell), cv = Math.floor(v / cell)
        const mu = (cu + 0.5) * cell, mv = (cv + 0.5) * cell
        const key = cu * 100003 + cv
        let r = radii.get(key)
        if (r === undefined) {
          const sx = ox + mu * cos - mv * sin, sy = oy + mu * sin + mv * cos, q = cell / 4
          const t = (ink(sx, sy) + ink(sx - q, sy - q) + ink(sx + q, sy - q) + ink(sx - q, sy + q) + ink(sx + q, sy + q)) / 5
          // area follows tone; the top end grows to the cell corners so solids print solid
          r = cell * (t <= 0.785 ? Math.sqrt(t / Math.PI) : 0.5 + ((t - 0.785) / 0.215) * 0.22)
          radii.set(key, r)
        }
        paint((y * w + x) * 4, r ? clamp(r - Math.hypot(u - mu, v - mv) + 0.5) : 0)
      }
    }
    return out
  }

  const cell = Math.max(1, fx.pixel * scale)
  const x0 = Math.floor(-ox / cell), y0 = Math.floor(-oy / cell)
  const cols = Math.floor((w - 1 - ox) / cell) - x0 + 2, rows = Math.floor((h - 1 - oy) / cell) - y0 + 2
  const tone = new Float32Array(cols * rows)
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++)
      tone[j * cols + i] = ink(ox + (x0 + i + 0.5) * cell, oy + (y0 + j + 0.5) * cell)

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i, old = tone[k]
      if (fx.mode === 'bayer') {
        tone[k] = old > bayer8[(y0 + j) & 7][(x0 + i) & 7] ? 1 : 0
        continue
      }
      const on = old >= 0.5 ? 1 : 0, err = old - on
      tone[k] = on
      if (i + 1 < cols) tone[k + 1] += (err * 7) / 16
      if (j + 1 < rows) {
        if (i > 0) tone[k + cols - 1] += (err * 3) / 16
        tone[k + cols] += (err * 5) / 16
        if (i + 1 < cols) tone[k + cols + 1] += err / 16
      }
    }
  }
  for (let y = 0; y < h; y++) {
    const j = Math.floor((y + 0.5 - oy) / cell) - y0
    for (let x = 0; x < w; x++) paint((y * w + x) * 4, tone[j * cols + Math.floor((x + 0.5 - ox) / cell) - x0])
  }
  return out
}
