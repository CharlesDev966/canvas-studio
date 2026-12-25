import { forwardRef, useCallback, type ReactNode } from 'react'
import paper from 'paper'
import Stage, { type StageHandle } from '../shared/Stage'
import { family, measurer, paintBackground } from '../shared/paint'
import type { BackdropState, LayerId, Shadow } from './types'

export type BackdropHandle = StageHandle
export interface Box { cx: number; cy: number; w: number; h: number } // unrotated, in export pixels
export type Boxes = Partial<Record<LayerId, Box>>

// Writes one line. Letter spacing places characters one by one, from measured prefixes so kerning holds.
function write(scope: paper.PaperScope, content: string, size: number, weight: number, spacing: number, x: number, y: number, align: 'left' | 'center' | 'right') {
  const measure = measurer(size, weight)
  const extra = spacing * size
  const chars = Array.from(content)
  const total = measure(content) + extra * Math.max(0, chars.length - 1)
  const left = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  const pieces = spacing ? chars.map((c, i) => [c, left + measure(chars.slice(0, i).join('')) + extra * i] as const) : [[content, left] as const]
  return pieces.map(([piece, px]) => new scope.PointText({ point: [px, y], content: piece, fontFamily: family, fontWeight: weight, fontSize: size }))
}

const widthOf = (content: string, size: number, weight: number, spacing: number) =>
  measurer(size, weight)(content) + spacing * size * Math.max(0, Array.from(content).length - 1)

// Sizes the headline block, shrinking everything together if it would not fit.
function layout(s: BackdropState['headline'], maxWidth: number, maxHeight: number) {
  const heads = s.text.trim() ? s.text.replace(/\s+$/, '').split('\n') : []
  const subs = s.subtitle.trim() ? [s.subtitle.trim()] : []
  if (!s.enabled || (!heads.length && !subs.length)) return null
  const subSize = Math.max(12, s.size * 0.45)
  const lines = [
    ...heads.map((content, i) => ({ content, size: s.size, weight: s.weight as number, advance: s.size * (subs.length && i === heads.length - 1 ? 1.4 : 1.2) })),
    ...subs.map((content) => ({ content, size: subSize, weight: 500, advance: subSize * 1.5 }))
  ]
  const widest = Math.max(...lines.map((l) => widthOf(l.content, l.size, l.weight, s.spacing)))
  const total = lines.reduce((sum, l) => sum + l.advance, 0)
  const fit = Math.min(1, maxWidth / widest, maxHeight / total)
  return { lines: lines.map((l) => ({ ...l, size: l.size * fit, advance: l.advance * fit })), width: widest * fit, height: total * fit }
}

function paintText(scope: paper.PaperScope, items: paper.PointText[], color: string, shadow: Shadow, size: number) {
  const ink = new scope.Color(color)
  items.forEach((item) => {
    item.fillColor = ink
    if (shadow === 'none') return
    const strong = shadow === 'strong'
    // dark text gets a light halo instead of a dark shadow
    item.shadowColor = (ink.gray ?? 0) < 0.55 ? new scope.Color(0, 0, 0, strong ? 0.75 : 0.4) : new scope.Color(1, 1, 1, strong ? 0.9 : 0.55)
    item.shadowBlur = size * (strong ? 0.3 : 0.2)
    item.shadowOffset = new scope.Point(0, size * (strong ? 0.08 : 0.04))
  })
}

function draw(scope: paper.PaperScope, s: BackdropState, image: HTMLImageElement | null): Boxes {
  const { width: w, height: h, headline, watermark } = s
  paintBackground(scope, s, w, h)

  const margin = Math.min(w, h) * 0.04
  const block = layout(headline, w - margin * 2, h * 0.55)
  const gap = margin * 1.5
  let blockTop = (h - (block?.height ?? 0)) / 2
  let head = 0, foot = 0
  if (block && headline.position === 'top') { blockTop = gap; head = gap + block.height }
  if (block && headline.position === 'bottom') { blockTop = h - gap * 1.6 - block.height; foot = h - blockTop }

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
      const top = new scope.Path.Rectangle(new scope.Rectangle(card.left, card.top, cardW, bar))
      top.fillColor = new scope.Color(s.frame === 'mac-dark' ? '#26262b' : '#ececef')
      parts.push(top)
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

  const boxes: Boxes = {}
  // applies the manual offset and rotation, and reports where the layer is
  const place = (id: LayerId, items: paper.Item[], box: Box, opacity = 1) => {
    const group = new scope.Group(items)
    const moved = { ...box, cx: box.cx + s[id].x * w, cy: box.cy + s[id].y * h }
    group.translate(new scope.Point(s[id].x * w, s[id].y * h))
    group.rotate(s[id].rotation, new scope.Point(moved.cx, moved.cy))
    group.opacity = opacity
    boxes[id] = moved
  }

  if (block) {
    let y = blockTop
    const items: paper.PointText[] = []
    block.lines.forEach((line) => {
      if (line.content) {
        const row = write(scope, line.content, line.size, line.weight, headline.spacing, w / 2, y + line.size * 0.95, 'center')
        paintText(scope, row, headline.color, headline.shadow, line.size)
        items.push(...row)
      }
      y += line.advance
    })
    place('headline', items, { cx: w / 2, cy: blockTop + block.height / 2, w: block.width, h: block.height })
  }

  if (watermark.enabled && watermark.text.trim()) {
    const content = watermark.text.trim()
    const size = watermark.size * Math.min(1, (w - margin * 2) / widthOf(content, watermark.size, 600, 0))
    const width = widthOf(content, size, 600, 0), height = size * 1.25
    const right = watermark.corner.endsWith('right'), bottom = watermark.corner.startsWith('bottom')
    const cx = right ? w - margin - width / 2 : margin + width / 2
    const cy = bottom ? h - margin - height / 2 : margin + height / 2
    const row = write(scope, content, size, 600, 0, cx, cy + size * 0.35, 'center')
    paintText(scope, row, watermark.color, 'none', size)
    place('watermark', row, { cx, cy, w: width, h: height }, watermark.opacity / 100)
  }
  return boxes
}

interface Props { state: BackdropState; image: HTMLImageElement | null; onBoxes: (boxes: Boxes) => void; onBackground: () => void; children?: ReactNode }

const BackdropCanvas = forwardRef<BackdropHandle, Props>(({ state, image, onBoxes, onBackground, children }, handle) => {
  const render = useCallback((scope: paper.PaperScope) => onBoxes(draw(scope, state, image)), [state, image, onBoxes])
  return (
    <Stage ref={handle} width={state.width} height={state.height} label="Backdrop preview" draw={render} onPoint={onBackground}>
      {children}
    </Stage>
  )
})
export default BackdropCanvas
