import paper from 'paper'
import { family, measurer, paintBackground, type Background } from '../shared/paint'

export const sizes = { ios69: [1320, 2868, 'iPhone 6.9" / 6.7"'], ios65: [1242, 2688, 'iPhone 6.5"'], play: [1080, 1920, 'Google Play Phone'], ipad: [2064, 2752, 'iPad Pro 13"'] } as const
export const layouts = { classic: 'Top Caption', bottom: 'Bottom Caption', left: 'Tilted Left', right: 'Tilted Right', full: 'Floating Full', bridge: 'Panoramic Bridge' } as const
export const bezels = { black: 'Titanium Black', silver: 'Natural Silver', frameless: 'Frameless', glass: 'Glass Card' } as const

export interface Slide { id: string; layout: keyof typeof layouts; kicker: string; headline: string; subtitle: string; image: HTMLImageElement | null; demo: number; bg: Background }
export interface Shots {
  size: keyof typeof sizes; sync: boolean; bg: Background; bezel: keyof typeof bezels; island: boolean
  scale: number; offset: number; weight: number; color: string; align: 'center' | 'left'; shadow: boolean; slides: Slide[]
}

function box(scope: paper.PaperScope, x: number, y: number, w: number, h: number, r: number, fill: any) {
  const path = new scope.Path.Rectangle(new scope.Rectangle(x, y, w, h), new scope.Size(r, r))
  path.fillColor = fill
  return path
}

// placeholder app screens, so the set looks finished before any upload
function demo(scope: paper.PaperScope, r: paper.Rectangle, kind: number) {
  const u = r.width / 100, items: paper.Item[] = []
  const add = (x: number, y: number, w: number, h: number, color: string, round = 4) => items.push(box(scope, r.x + x * u, r.y + y * u, w * u, h * u, round * u, color))
  const dark = kind === 1, card = dark ? '#1e293b' : '#ffffff', ink = dark ? '#f8fafc' : '#0f172a'
  add(0, 0, 100, r.height / u, dark ? '#0f172a' : '#f1f5f9', 0)
  add(8, 18, 44, 7, ink); add(8, 28, 28, 3, '#94a3b8', 1.5); add(80, 17, 12, 12, '#6366f1', 6)
  if (kind === 1) {
    add(8, 38, 84, 62, card, 6)
    ;[20, 34, 26, 46, 38, 52].forEach((h, i) => add(16 + i * 12, 92 - h, 7, h, i === 5 ? '#22d3ee' : '#6366f1', 2))
  } else add(8, 38, 84, kind ? 84 : 48, kind ? '#f472b6' : '#6366f1', 7)
  const top = kind === 0 ? 92 : kind === 1 ? 106 : 128
  for (let i = 0; top + i * 22 + 18 < r.height / u; i++) {
    add(8, top + i * 22, 84, 18, card, 5); add(13, top + 4 + i * 22, 10, 10, ['#22d3ee', '#f59e0b', '#34d399'][i % 3], 3)
    add(28, top + 5 + i * 22, 40, 3.5, ink, 1.5); add(28, top + 11 + i * 22, 26, 2.5, '#94a3b8', 1)
  }
  return items
}

function phone(scope: paper.PaperScope, st: Shots, slide: Slide, shift: number, pushed: boolean) {
  const [w, h] = sizes[st.size], ratio = w / h, tablet = st.size === 'ipad'
  let pw = w * (tablet ? 0.7 : 0.76) * (st.scale / 100)
  if (slide.layout === 'full') pw = Math.min(pw, h * 0.64 * ratio * (st.scale / 100))
  const pad = pw * { black: 0.035, silver: 0.035, frameless: 0, glass: 0.05 }[st.bezel]
  const sw = pw - pad * 2, sh = sw / ratio, ph = sh + pad * 2, round = pw * (tablet ? 0.06 : 0.14)
  const cx = shift + (slide.layout === 'bridge' ? w : pushed ? w * 0.74 : w / 2)
  const top = { classic: h * 0.28, bottom: h * 0.71 - ph, left: h * 0.66 - ph / 2, right: h * 0.66 - ph / 2, full: h * 0.63 - ph / 2, bridge: h * 0.3 }[slide.layout] + (st.offset / 100) * h
  const x = cx - pw / 2
  const style = { black: ['#1c1c1e', '#55555a'], silver: ['#d8d8dd', '#ffffff'], frameless: ['#000000', 'rgba(255,255,255,0.45)'], glass: ['rgba(255,255,255,0.24)', 'rgba(255,255,255,0.6)'] }[st.bezel]
  const body = box(scope, x, top, pw, ph, round, new scope.Color(style[0]))
  body.shadowColor = new scope.Color(0, 0, 0, 0.35); body.shadowBlur = w * 0.07; body.shadowOffset = new scope.Point(0, w * 0.035)
  const screen = new scope.Rectangle(x + pad, top + pad, sw, sh), inner = Math.max(round - pad, 0)
  const clip = box(scope, screen.x, screen.y, sw, sh, inner, '#000')
  let content: paper.Item[]
  if (slide.image) {
    const raster = new scope.Raster(slide.image)
    raster.scale(Math.max(sw / slide.image.naturalWidth, sh / slide.image.naturalHeight))
    raster.position = screen.center
    content = [raster]
  } else content = demo(scope, screen, slide.demo)
  const view = new scope.Group([clip, ...content]); view.clipped = true
  const edge = box(scope, x, top, pw, ph, round, null)
  edge.strokeColor = new scope.Color(style[1]); edge.strokeWidth = w * 0.003
  const parts: paper.Item[] = [body, view, edge]
  if (st.island && !tablet && st.bezel !== 'frameless') parts.push(box(scope, cx - sw * 0.15, top + pad + sw * 0.03, sw * 0.3, sw * 0.085, sw * 0.0425, '#000'))
  const group = new scope.Group(parts)
  if (slide.layout === 'left') group.rotate(-8)
  if (slide.layout === 'right') group.rotate(8)
}

function copyText(scope: paper.PaperScope, st: Shots, slide: Slide) {
  const [w, h] = sizes[st.size], pad = w * 0.08, max = w - pad * 2, centre = st.align === 'center'
  const wrap = (text: string, size: number) => {
    const fits = measurer(size, st.weight), lines: string[] = []
    text.split(/\s+/).filter(Boolean).forEach((word) => {
      const last = lines[lines.length - 1]
      if (last && fits(`${last} ${word}`) <= max) lines[lines.length - 1] = `${last} ${word}`
      else lines.push(word)
    })
    return lines
  }
  let size = w * 0.1, lines = wrap(slide.headline, size)
  while (size > w * 0.04 && (lines.length > 2 || lines.some((l) => measurer(size, st.weight)(l) > max))) { size *= 0.94; lines = wrap(slide.headline, size) }
  let y = slide.layout === 'bottom' ? h * 0.755 : h * 0.055
  const text = (value: string, s: number, weight: number, left: number, baseline: number, alpha = 1, justification: string = st.align) => {
    const node = new scope.PointText({ point: [left, baseline], content: value, justification, fontFamily: family, fontWeight: weight, fontSize: s })
    const color = new scope.Color(st.color); color.alpha = alpha
    node.fillColor = color
    if (st.shadow) { node.shadowColor = new scope.Color(0, 0, 0, 0.3); node.shadowBlur = w * 0.015; node.shadowOffset = new scope.Point(0, w * 0.004) }
  }
  const x = centre ? w / 2 : pad
  if (slide.kicker) {
    const s = w * 0.028, label = slide.kicker.toUpperCase(), width = measurer(s, 700)(label) + s * 2, left = centre ? x - width / 2 : pad
    const pill = box(scope, left, y, width, s * 2.1, s * 1.05, new scope.Color(st.color))
    pill.fillColor!.alpha = 0.18
    text(label, s, 700, left + width / 2, y + s * 1.42, 1, 'center')
    y += s * 3.2
  }
  lines.forEach((line) => { text(line, size, st.weight, x, y + size * 0.95); y += size * 1.16 })
  if (slide.subtitle) {
    const s = Math.min(w * 0.042, (w * 0.042 * max) / Math.max(1, measurer(w * 0.042, 500)(slide.subtitle)))
    text(slide.subtitle, s, 500, x, y + s * 1.6, 0.8)
  }
}

export function drawSlide(scope: paper.PaperScope, st: Shots, i: number) {
  const [w, h] = sizes[st.size], slide = st.slides[i], layer = scope.project.activeLayer
  if (st.sync) {
    // one wide background, shifted so each slide shows its own part of it
    const before = layer.children.length
    paintBackground(scope, st.bg, w * st.slides.length, h)
    layer.children.slice(before).forEach((item) => item.translate(new scope.Point(-i * w, 0)))
  } else paintBackground(scope, slide.bg, w, h)
  const prev = st.slides[i - 1]
  if (prev?.layout === 'bridge') phone(scope, st, prev, -w, false)
  phone(scope, st, slide, 0, prev?.layout === 'bridge' && slide.layout !== 'bridge')
  copyText(scope, st, slide)
}

export async function renderSlide(st: Shots, i: number) {
  const [w, h] = sizes[st.size], canvas = document.createElement('canvas'), scope = new paper.PaperScope()
  canvas.setAttribute('hidpi', 'off')
  scope.setup(canvas)
  scope.view.viewSize = new scope.Size(w, h)
  drawSlide(scope, st, i)
  scope.view.update()
  const blob = await new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('render'))), 'image/png'))
  scope.project.remove()
  paper.activate()
  return blob
}
