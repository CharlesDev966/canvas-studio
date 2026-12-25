import type paper from 'paper'

// Orb positions are fractions of the box being filled; spread is a percentage of its longer side.
export interface Orb { x: number; y: number; color: string; spread: number }
export interface Aura { base: string; orbs: Orb[]; grain: number }
export const MIN_ORBS = 3, MAX_ORBS = 5

const spots = [[0.18, 0.22, 70], [0.82, 0.28, 60], [0.62, 0.86, 75], [0.16, 0.82, 45], [0.52, 0.46, 35]]
const make = (base: string, colors: string[]): Aura => ({ base, grain: 6, orbs: colors.map((color, i) => ({ color, x: spots[i][0], y: spots[i][1], spread: spots[i][2] })) })

export const auraPresets = [
  { name: 'Emerald Lime', aura: make('#060907', ['#10b968', '#b5ff1a', '#0b6b45']) },
  { name: 'Ultraviolet', aura: make('#08060f', ['#6d28d9', '#ec4899', '#2563eb']) },
  { name: 'Deep Ocean', aura: make('#030a14', ['#0ea5e9', '#14b8a6', '#1e3a8a']) },
  { name: 'Ember', aura: make('#0d0604', ['#f97316', '#e11d48', '#fbbf24']) },
  { name: 'Soft Peach', aura: make('#ffffff', ['#ffb4a2', '#ffd6a5', '#cdb4f6']) },
  { name: 'Mint Paper', aura: make('#ffffff', ['#a7f3d0', '#d9f99d', '#bae6fd']) }
]
export const defaultAura = () => structuredClone(auraPresets[0].aura)

export const shuffleAura = (a: Aura, random = Math.random): Aura => ({
  ...a,
  orbs: a.orbs.map((o) => ({ ...o, x: 0.08 + random() * 0.84, y: 0.08 + random() * 0.84, spread: Math.round(30 + random() * 60) }))
})

// Layered vector radial gradients, so the canvas, PNG and SVG all come from the same shapes.
export function paintAura(scope: paper.PaperScope, a: Aura, box: paper.Rectangle): paper.Item[] {
  const reach = Math.max(box.width, box.height)
  const base = new scope.Path.Rectangle(box)
  base.fillColor = new scope.Color(a.base)
  return [base, ...a.orbs.map((o) => {
    const at = box.topLeft.add(new scope.Point(o.x * box.width, o.y * box.height))
    const stop = (alpha: number) => { const c = new scope.Color(o.color); c.alpha = alpha; return c }
    const layer = new scope.Path.Rectangle(box)
    // a gaussian-like falloff avoids a visible rim
    layer.fillColor = {
      gradient: { stops: [[stop(1), 0], [stop(0.8), 0.25], [stop(0.45), 0.5], [stop(0.15), 0.75], [stop(0), 1]], radial: true },
      origin: at, destination: at.add(new scope.Point((o.spread / 100) * reach, 0))
    } as unknown as paper.Color
    return layer
  })]
}

const grains = new Map<string, HTMLCanvasElement>()
// Seeded noise, cached by size because shapes redraw on every pointer move.
export function grainCanvas(width: number, height: number) {
  const k = Math.min(1, 1600 / Math.max(width, height))
  const w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k)), key = `${w}x${h}`
  let out = grains.get(key)
  if (out) return out
  out = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const ctx = out.getContext('2d')!, pixels = ctx.createImageData(w, h)
  let n = 1
  for (let i = 0; i < pixels.data.length; i += 4) {
    n = (n * 16807) % 2147483647
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = n & 255
    pixels.data[i + 3] = 255
  }
  ctx.putImageData(pixels, 0, 0)
  if (grains.size >= 6) grains.delete(grains.keys().next().value!)
  grains.set(key, out)
  return out
}
