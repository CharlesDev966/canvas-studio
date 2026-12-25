import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import paper from 'paper'
import type { BackdropState } from './types'

export interface BackdropHandle { toBlob: () => Promise<Blob> }

// Seeded noise, so the grain does not shimmer while other settings change.
function noise(width: number, height: number) {
  const make = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h })
  const tile = make(256, 256), t = tile.getContext('2d')!
  const pixels = t.createImageData(256, 256)
  let n = 1
  for (let i = 0; i < pixels.data.length; i += 4) {
    n = (n * 16807) % 2147483647
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = n & 255
    pixels.data[i + 3] = 255
  }
  t.putImageData(pixels, 0, 0)
  const full = make(width, height), f = full.getContext('2d')!
  f.fillStyle = f.createPattern(tile, 'repeat')!
  f.fillRect(0, 0, width, height)
  return full
}

const family = '"One UI Sans", Inter, system-ui, sans-serif'
const ruler = document.createElement('canvas').getContext('2d')!
const measurer = (size: number, weight: number) => {
  const font = `${weight} ${size}px ${family}`
  return (text: string) => { ruler.font = font; return ruler.measureText(text).width }
}

// Sizes the headline block, shrinking everything together if it would not fit.
function layout(s: BackdropState, maxWidth: number, maxHeight: number) {
  const heads = s.text.trim() ? s.text.replace(/\s+$/, '').split('\n') : []
  const subs = s.subtitle.trim() ? [s.subtitle.trim()] : []
  if (!heads.length && !subs.length) return null
  const subSize = Math.max(12, s.textSize * 0.45)
  const lines = [
    ...heads.map((content, i) => ({ content, size: s.textSize, weight: s.weight as number, advance: s.textSize * (subs.length && i === heads.length - 1 ? 1.4 : 1.2) })),
    ...subs.map((content) => ({ content, size: subSize, weight: 500, advance: subSize * 1.5 }))
  ]
  const widest = Math.max(...lines.map((l) => measurer(l.size, l.weight)(l.content) + s.spacing * l.size * (Array.from(l.content).length - 1)))
  const total = lines.reduce((sum, l) => sum + l.advance, 0)
  const fit = Math.min(1, maxWidth / widest, maxHeight / total)
  return { lines: lines.map((l) => ({ ...l, size: l.size * fit, advance: l.advance * fit })), height: total * fit }
}

function draw(scope: paper.PaperScope, s: BackdropState, image: HTMLImageElement | null, grain: HTMLCanvasElement) {
  scope.activate()
  scope.project.activeLayer.removeChildren()
  const { width: w, height: h } = s
  const all = new scope.Rectangle(0, 0, w, h)
  const [a, b, c] = s.colors
  const stops = s.third ? [a, b, c] : [a, b]
  const fill = (color: unknown, rect = all) => {
    const path = new scope.Path.Rectangle(rect)
    path.fillColor = color as paper.Color
    return path
  }

  // background
  if (s.mode === 'solid') fill(new scope.Color(a))
  else {
    // CSS convention: 0° runs bottom to top, 90° left to right
    const r = (s.angle * Math.PI) / 180, dx = Math.sin(r), dy = -Math.cos(r)
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2
    const step = new scope.Point(dx * half, dy * half)
    fill({ gradient: { stops }, origin: all.center.subtract(step), destination: all.center.add(step) })
    if (s.mode === 'mesh') {
      const spots = [[0.15, 0.2, 1], [0.85, 0.15, 2], [0.75, 0.85, 0], [0.2, 0.9, 2], [0.5, 0.45, 1]]
      spots.forEach(([x, y, i]) => {
        // the angle rotates the blobs around the centre
        const p = new scope.Point(x * w, y * h).rotate(s.angle - 135, all.center)
        const color = new scope.Color(stops[i % stops.length]), clear = color.clone()
        clear.alpha = 0
        fill({ gradient: { stops: [color, clear], radial: true }, origin: p, destination: p.add(new scope.Point(Math.max(w, h) * 0.55, 0)) })
      })
    }
  }
  if (s.grain > 0) {
    const layer = new scope.Raster(grain)
    layer.position = all.center
    layer.opacity = s.grain / 100
  }

  const ink = new scope.Color(s.textColor === 'white' ? '#ffffff' : '#141416')
  const margin = Math.min(w, h) * 0.04
  const badgeSize = Math.max(11, Math.min(w, h) * 0.022)
  const badgeRoom = s.badge ? badgeSize * 2 + margin * 0.5 : 0

  // headline and subtitle are measured first, so the screenshot can make room for them
  const block = s.textKind === 'headline' ? layout(s, w - margin * 2, h * 0.55) : null
  const gap = margin * 1.5
  let blockTop = (h - (block?.height ?? 0)) / 2
  let head = 0, foot = 0
  if (block && s.position === 'top') { blockTop = gap; head = gap + block.height }
  if (block && s.position === 'bottom') { blockTop = h - gap - badgeRoom - block.height; foot = h - blockTop }

  if (image) {
    const boxW = (w * s.scale) / 100, boxH = ((h - head - foot) * s.scale) / 100
    const mac = s.frame === 'mac-dark' || s.frame === 'mac-light'
    const barRatio = mac ? 0.045 : 0 // bar height relative to card width
    const cardW = Math.min(boxW, boxH / (image.naturalHeight / image.naturalWidth + barRatio))
    const bar = cardW * barRatio, imageH = (cardW * image.naturalHeight) / image.naturalWidth
    const card = new scope.Rectangle((w - cardW) / 2, head + (h - head - foot - imageH - bar) / 2, cardW, imageH + bar)
    const radius = new scope.Size(s.radius, s.radius)

    if (s.shadow > 0) {
      const caster = new scope.Path.Rectangle(card, radius)
      caster.fillColor = new scope.Color('#ffffff')
      caster.shadowColor = new scope.Color(0, 0, 0, 0.2 + s.shadow / 160)
      caster.shadowBlur = (Math.max(w, h) * s.shadow) / 1200
      caster.shadowOffset = new scope.Point(0, (Math.max(w, h) * s.shadow) / 4000)
    }

    const mask = new scope.Path.Rectangle(card, radius)
    const raster = new scope.Raster(image)
    raster.scale(cardW / image.naturalWidth)
    raster.position = new scope.Point(w / 2, card.top + bar + imageH / 2)
    const parts: paper.Item[] = [mask, raster]
    if (mac) {
      parts.push(fill(new scope.Color(s.frame === 'mac-dark' ? '#26262b' : '#ececef'), new scope.Rectangle(card.left, card.top, cardW, bar)))
      ;['#ff5f57', '#febc2e', '#28c840'].forEach((color, i) => {
        const dot = new scope.Path.Circle(new scope.Point(card.left + bar * (0.6 + i * 0.55), card.top + bar / 2), bar * 0.17)
        dot.fillColor = new scope.Color(color)
        parts.push(dot)
      })
    }
    new scope.Group(parts).clipped = true

    if (s.frame === 'glass') {
      const pad = Math.max(8, cardW * 0.018)
      const outer = new scope.Path.Rectangle(card.expand(pad * 2), new scope.Size(s.radius + pad, s.radius + pad))
      const ring = new scope.CompoundPath({ children: [outer, new scope.Path.Rectangle(card, radius)], fillRule: 'evenodd' })
      ring.fillColor = new scope.Color(1, 1, 1, 0.25)
      ring.strokeColor = new scope.Color(1, 1, 1, 0.55)
      ring.strokeWidth = Math.max(1, pad * 0.1)
    }
  }

  const shade = (item: paper.Item, size: number) => {
    if (s.textShadow === 'none') return
    const strong = s.textShadow === 'strong'
    // dark text gets a light halo instead of a dark shadow
    item.shadowColor = s.textColor === 'white' ? new scope.Color(0, 0, 0, strong ? 0.75 : 0.4) : new scope.Color(1, 1, 1, strong ? 0.9 : 0.55)
    item.shadowBlur = size * (strong ? 0.3 : 0.2)
    item.shadowOffset = new scope.Point(0, size * (strong ? 0.08 : 0.04))
  }
  // Writes one line. Letter spacing places characters one by one, from measured prefixes so kerning holds.
  const write = (content: string, size: number, weight: number, x: number, y: number, align: 'center' | 'right') => {
    const measure = measurer(size, weight)
    const extra = s.spacing * size
    const chars = Array.from(content)
    const total = measure(content) + extra * Math.max(0, chars.length - 1)
    const left = align === 'center' ? x - total / 2 : x - total
    const pieces = s.spacing ? chars.map((c, i) => [c, left + measure(chars.slice(0, i).join('')) + extra * i] as const) : [[content, left] as const]
    pieces.forEach(([piece, px]) => {
      const text = new scope.PointText({ point: [px, y], content: piece, fontFamily: family, fontWeight: weight, fontSize: size })
      text.fillColor = ink
      shade(text, size)
    })
  }

  if (block) {
    let y = blockTop
    block.lines.forEach((line) => {
      if (line.content) write(line.content, line.size, line.weight, w / 2, y + line.size * 0.95, 'center')
      y += line.advance
    })
  }
  if (s.textKind === 'watermark' && s.text) {
    const content = s.text.replace(/\n/g, ' ')
    const measure = measurer(s.textSize, s.weight)
    const width = measure(content) + s.spacing * s.textSize * (Array.from(content).length - 1)
    const size = s.textSize * Math.min(1, (w - margin * 2) / width)
    write(content, size, s.weight, w - margin, h - margin - badgeRoom, 'right')
  }

  if (s.badge) {
    const label = 'Made with Cloudie', height = badgeSize * 2
    const width = measurer(badgeSize, 600)(label) + badgeSize * 1.8
    const pill = new scope.Path.Rectangle(
      new scope.Rectangle(w - margin - width, h - margin - height, width, height), new scope.Size(height / 2, height / 2))
    pill.fillColor = new scope.Color('#000000')
    const text = new scope.PointText({
      point: [w - margin - width / 2, h - margin - height / 2 + badgeSize * 0.35], content: label,
      justification: 'center', fontFamily: family, fontWeight: 600, fontSize: badgeSize
    })
    text.fillColor = new scope.Color('#ffffff')
    new scope.Group([pill, text]).opacity = 0.55
  }
  scope.view.update()
}

const BackdropCanvas = forwardRef<BackdropHandle, { state: BackdropState; image: HTMLImageElement | null }>(({ state, image }, handle) => {
  const ref = useRef<HTMLCanvasElement>(null)
  const scope = useRef<paper.PaperScope | null>(null)
  const grain = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    // a private scope keeps this tool away from the studio's Paper.js project
    const own = new paper.PaperScope()
    own.setup(ref.current!)
    scope.current = own
    return () => {
      own.project.remove()
      scope.current = null
      paper.activate()
    }
  }, [])

  useEffect(() => {
    const own = scope.current!
    const { width, height } = state
    own.view.viewSize = new own.Size(width, height) // the canvas always holds full-resolution pixels
    if (grain.current?.width !== width || grain.current.height !== height) grain.current = noise(width, height)
    draw(own, state, image, grain.current)
  }, [state, image])

  useImperativeHandle(handle, () => ({
    toBlob: () => new Promise<Blob>((done, fail) => {
      scope.current!.view.update()
      ref.current!.toBlob((blob) => (blob ? done(blob) : fail(new Error('Could not render the PNG'))), 'image/png')
    })
  }), [])

  // hidpi off: one canvas pixel per export pixel, scaled down with CSS
  return <canvas ref={ref} {...{ hidpi: 'off' }} role="img" aria-label="Backdrop preview"
    className="h-auto max-h-[60vh] w-auto max-w-full !touch-auto rounded-xl shadow-2xl shadow-black/30 lg:max-h-[calc(100vh-8rem)]" />
})
export default BackdropCanvas
