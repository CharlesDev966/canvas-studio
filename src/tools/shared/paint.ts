import type paper from 'paper'
import { paintAura, type Aura } from '../../aura'

export interface Background { mode: 'solid' | 'linear' | 'mesh' | 'aura'; aura?: Aura; colors: [string, string, string]; third: boolean; angle: number; grain: number }

export const family = '"One UI Sans", Inter, system-ui, sans-serif'
let ruler: CanvasRenderingContext2D | null = null
export const measurer = (size: number, weight: number) => {
  ruler ??= document.createElement('canvas').getContext('2d')!
  const font = `${weight} ${size}px ${family}`
  return (text: string) => { ruler!.font = font; return ruler!.measureText(text).width }
}

const make = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height })
let cached: HTMLCanvasElement | null = null
// Seeded noise, so the grain does not shimmer while other settings change.
export function noise(width: number, height: number) {
  if (cached?.width === width && cached.height === height) return cached
  const tile = make(256, 256), t = tile.getContext('2d')!
  const pixels = t.createImageData(256, 256)
  let n = 1
  for (let i = 0; i < pixels.data.length; i += 4) {
    n = (n * 16807) % 2147483647
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = n & 255
    pixels.data[i + 3] = 255
  }
  t.putImageData(pixels, 0, 0)
  cached = make(width, height)
  const f = cached.getContext('2d')!
  f.fillStyle = f.createPattern(tile, 'repeat')!
  f.fillRect(0, 0, width, height)
  return cached
}

// CSS convention: 0° runs bottom to top, 90° left to right
export function linear(scope: paper.PaperScope, rect: paper.Rectangle, stops: string[], angle: number) {
  const r = (angle * Math.PI) / 180, dx = Math.sin(r), dy = -Math.cos(r)
  const half = (Math.abs(rect.width * dx) + Math.abs(rect.height * dy)) / 2
  const step = new scope.Point(dx * half, dy * half)
  return { gradient: { stops }, origin: rect.center.subtract(step), destination: rect.center.add(step) } as unknown as paper.Color
}

export function paintBackground(scope: paper.PaperScope, s: Background, w: number, h: number) {
  const all = new scope.Rectangle(0, 0, w, h)
  const [a, b, c] = s.colors
  const stops = s.third ? [a, b, c] : [a, b]
  const fill = (color: unknown) => { new scope.Path.Rectangle(all).fillColor = color as paper.Color }
  if (s.mode === 'aura' && s.aura) paintAura(scope, s.aura, all)
  else if (s.mode === 'solid') fill(new scope.Color(a))
  else {
    fill(linear(scope, all, stops, s.angle))
    if (s.mode === 'mesh') {
      const spots = [[0.15, 0.2, 1], [0.85, 0.15, 2], [0.75, 0.85, 0], [0.2, 0.9, 2], [0.5, 0.45, 1]]
      spots.forEach(([x, y, i]) => {
        const p = new scope.Point(x * w, y * h).rotate(s.angle - 135, all.center)
        const color = new scope.Color(stops[i % stops.length]), clear = color.clone()
        clear.alpha = 0
        fill({ gradient: { stops: [color, clear], radial: true }, origin: p, destination: p.add(new scope.Point(Math.max(w, h) * 0.55, 0)) })
      })
    }
  }
  if (s.grain > 0) {
    const layer = new scope.Raster(noise(w, h))
    layer.position = all.center
    layer.opacity = s.grain / 100
  }
}
