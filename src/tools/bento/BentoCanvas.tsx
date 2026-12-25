import { forwardRef, useCallback } from 'react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import paper from 'paper'
import Stage, { type StageHandle } from '../shared/Stage'
import { family, linear, measurer, noise, paintBackground } from '../shared/paint'
import { icons } from './icons'
import { formats, tileRects, type BentoState, type Tile } from './types'

function wrap(text: string, size: number, weight: number, max: number) {
  const measure = measurer(size, weight)
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = ['']
    paragraph.split(/\s+/).forEach((word) => {
      const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word
      if (measure(next) <= max || !lines[lines.length - 1]) lines[lines.length - 1] = next
      else lines.push(word)
    })
    return lines
  })
}

function content(scope: paper.PaperScope, t: Tile, r: paper.Rectangle) {
  const unit = Math.min(r.width, r.height)
  const pad = unit * 0.11
  const max = r.width - pad * 2
  const x = t.align === 'center' ? r.center.x : r.left + pad
  const ink = new scope.Color(t.textColor)
  const items: paper.Item[] = []
  const text = (value: string, size: number, weight: number, baseline: number, alpha = 1, left = x, justification: string = t.align) => {
    const node = new scope.PointText({ point: [left, baseline], content: value, justification, fontFamily: family, fontWeight: weight, fontSize: size })
    const color = ink.clone()
    color.alpha = alpha
    node.fillColor = color
    items.push(node)
  }
  const fitted = (value: string, size: number, weight: number) => Math.min(size, (size * max) / Math.max(1, measurer(size, weight)(value)))

  if (t.mode === 'stat') {
    const label = fitted(t.label, unit * 0.09, 500)
    const value = fitted(t.value, unit * 0.3, 800)
    const labelY = r.bottom - pad
    text(t.label, label, 500, labelY, 0.75)
    text(t.value, value, 800, labelY - label * 1.6)
    if (t.badge) {
      const size = unit * 0.065, height = size * 2
      const width = measurer(size, 600)(t.badge) + size * 1.6
      const left = t.align === 'center' ? r.center.x - width / 2 : r.left + pad
      const pillShape = new scope.Path.Rectangle(new scope.Rectangle(left, r.top + pad, width, height), new scope.Size(height / 2, height / 2))
      pillShape.fillColor = ink.clone()
      pillShape.fillColor.alpha = 0.16
      items.push(pillShape)
      text(t.badge, size, 600, r.top + pad + size * 1.35, 1, left + width / 2, 'center')
    }
  }

  if (t.mode === 'feature') {
    // shrink everything together until it fits the tile
    const big = r.width > r.height * 1.8 ? r.height * 1.45 : unit // short, wide tiles can carry larger type
    let scale = 1, block = 0, iconSize = 0, titles: string[] = [], lines: string[] = [], titleSize = 0, descSize = 0
    for (;;) {
      iconSize = t.icon ? big * 0.16 * scale : 0
      titleSize = big * 0.11 * scale
      descSize = big * 0.068 * scale
      titles = t.title ? wrap(t.title, titleSize, 700, max) : []
      lines = t.desc ? wrap(t.desc, descSize, 400, max) : []
      block = iconSize * 1.35 + titles.length * titleSize * 1.2 + lines.length * descSize * 1.45
      const widest = Math.max(0, ...titles.map(measurer(titleSize, 700)), ...lines.map(measurer(descSize, 400)))
      if ((block <= r.height - pad * 2 && widest <= max) || scale < 0.25) break
      scale *= 0.9
    }
    let y = r.bottom - pad - block
    if (t.icon) {
      const Icon = icons[t.icon as keyof typeof icons]
      if (Icon) {
        const art = scope.project.importSVG(renderToStaticMarkup(createElement(Icon, { color: ink.toCSS(true), size: 24 })))
        art.scale(iconSize / 24, new scope.Point(0, 0))
        art.translate(new scope.Point(t.align === 'center' ? x - iconSize / 2 : x, y))
        items.push(art)
      } else text(t.icon, iconSize * 0.9, 400, y + iconSize * 0.85)
      y += iconSize * 1.35
    }
    titles.forEach((line) => { text(line, titleSize, 700, y + titleSize * 0.9); y += titleSize * 1.2 })
    lines.forEach((line) => { text(line, descSize, 400, y + descSize * 1.05, 0.75); y += descSize * 1.45 })
  }

  if (t.mode === 'image' && !t.image) text('Upload or paste an image', Math.min(unit * 0.07, max / 14), 500, r.center.y, 0.55, r.center.x, 'center')
  return items
}

function draw(scope: paper.PaperScope, s: BentoState, canvas: HTMLCanvasElement) {
  const [w, h] = formats[s.format]
  paintBackground(scope, s, w, h)
  const tiles = s.tiles[s.template]

  // frosted tiles show a blurred copy of the background
  let frost: HTMLCanvasElement | null = null
  if (tiles.some((t) => t.glass)) {
    scope.view.update()
    frost = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const ctx = frost.getContext('2d')!
    ctx.filter = 'blur(28px)' // ignored where unsupported: the tile is then just translucent
    ctx.drawImage(canvas, -56, -56, w + 112, h + 112)
  }

  tileRects(s).forEach((box, i) => {
    const t = tiles[i]
    const r = new scope.Rectangle(box.x, box.y, box.width, box.height)
    const radius = new scope.Size(s.radius, s.radius)
    const shape = () => new scope.Path.Rectangle(r, radius)
    const parts: paper.Item[] = [shape()] // the first child is the clipping mask

    const base = shape()
    base.data.tile = i // for hit testing
    if (frost && t.glass) {
      const behind = new scope.Raster(frost)
      behind.position = new scope.Point(w / 2, h / 2)
      parts.push(behind)
      const tint = new scope.Color(t.bg)
      tint.alpha = 0.3
      base.fillColor = tint
    } else base.fillColor = t.gradient ? linear(scope, r, [t.bg, t.bg2], s.angle) : new scope.Color(t.bg)
    parts.push(base)

    if (t.mode === 'image' && t.image) {
      const image = new scope.Raster(t.image)
      const pick = t.fit === 'cover' ? Math.max : Math.min
      image.scale(pick(r.width / t.image.naturalWidth, r.height / t.image.naturalHeight))
      image.position = r.center
      parts.push(image)
    }
    if (t.mode === 'accent') {
      const grain = new scope.Raster(noise(w, h))
      grain.position = new scope.Point(w / 2, h / 2)
      grain.opacity = 0.08
      parts.push(grain)
    }
    parts.push(...content(scope, t, r))
    new scope.Group(parts).clipped = true

    if (t.glass) {
      const edge = shape()
      edge.strokeColor = new scope.Color(1, 1, 1, 0.35)
      edge.strokeWidth = 2
      edge.data.tile = i
    }
  })
}

interface Props { state: BentoState; onSelect: (tile: number | null) => void; selected: number | null }

const BentoCanvas = forwardRef<StageHandle, Props>(({ state, onSelect, selected }, handle) => {
  const [width, height] = formats[state.format]
  const render = useCallback((scope: paper.PaperScope) => draw(scope, state, scope.view.element), [state])
  // Paper.js hit testing, with the point already converted from screen to canvas pixels
  const press = useCallback((scope: paper.PaperScope, x: number, y: number) => {
    const hit = scope.project.hitTestAll(new scope.Point(x, y), { fill: true }).find((h) => h.item.data.tile !== undefined)
    onSelect(hit ? hit.item.data.tile : null)
  }, [onSelect])
  const box = selected === null ? null : tileRects(state)[selected]
  return (
    <Stage ref={handle} width={width} height={height} label="Bento grid preview" draw={render} onPoint={press}>
      {box && <div aria-hidden className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_1px_#18181b]"
        style={{ left: `${(box.x / width) * 100}%`, top: `${(box.y / height) * 100}%`, width: `${(box.width / width) * 100}%`, height: `${(box.height / height) * 100}%`, borderRadius: `${(state.radius / box.width) * 100}% / ${(state.radius / box.height) * 100}%` }} />}
    </Stage>
  )
})
export default BentoCanvas
