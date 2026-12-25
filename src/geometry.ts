import paper from 'paper'
import { facetItem } from './facet'
import { assets } from './assets'
import { defaultStyle, measure, glyphs } from './text'
import { expand } from './ops'
import { useStore, Shape, Plane } from './store'

// 30° isometric projections [a, b, c, d], applied about the shape's centre
const k = Math.cos(Math.PI / 6)
const planes: Record<Plane, [number, number, number, number]> = {
  top: [k, 0.5, -k, 0.5], left: [k, 0.5, 0, 1], right: [k, -0.5, 0, 1]
}
export const isoMatrix = (plane: Plane, c: paper.Point) =>
  new paper.Matrix().translate(c).append(new paper.Matrix(...planes[plane], 0, 0)).translate(c.multiply(-1))

const shade = (c: paper.Color, f: number) => new paper.Color(c.red * f, c.green * f, c.blue * f, c.alpha)

// The front face plus darker copies stacked behind it
export function makeItem(s: Shape): paper.Item {
  const face = makeFace(s), e = s.extrude
  if (!e || e.depth <= 0 || e.count < 1 || s.type === 'frame') return face
  const slices: paper.Item[] = []
  const solid = s.gradient?.stops[0]?.color ?? s.fill
  for (let i = e.count; i > 0; i--) {
    const copy = makeFace({ ...s, facet: undefined, image: undefined, gradient: undefined, fill: solid })
    const f = 0.65 - 0.2 * (i / e.count) // farther is darker
    const paint = (item: paper.Item) => {
      if (item instanceof paper.Group) return item.children.forEach(paint)
      if (item.fillColor) item.fillColor = shade(item.fillColor, f)
      if (item.strokeColor) item.strokeColor = shade(item.strokeColor, f)
    }
    paint(copy)
    copy.translate(new paper.Point({ length: (e.depth * i) / e.count, angle: e.angle }))
    slices.push(copy)
  }
  return new paper.Group([...slices, face])
}

const boxOf = (s: Shape) => new paper.Rectangle(s.x, s.y, Math.max(s.width, 0.1), Math.max(s.height, 0.1))

// The unrotated vector outline of anything except text.
export function makeOutline(s: Shape): paper.PathItem {
  const box = boxOf(s)
  if (s.type === 'ellipse') return new paper.Path.Ellipse(box)
  if (s.type === 'path') {
    const item = new paper.CompoundPath(s.d!)
    item.fillRule = 'evenodd'
    item.bounds = box
    return item
  }
  if (s.type === 'pen') return new paper.Path({
    segments: s.points!.map((p) => [s.x + p.x * s.width, s.y + p.y * s.height]),
    strokeCap: 'round', strokeJoin: 'round'
  })
  const radius = Math.min(s.radius ?? 0, box.width / 2, box.height / 2)
  return radius > 0 ? new paper.Path.Rectangle(box, new paper.Size(radius, radius)) : new paper.Path.Rectangle(box)
}

function paintFill(item: paper.Item, s: Shape, box: paper.Rectangle) {
  const g = s.gradient
  if (!g) { item.fillColor = s.fill ? new paper.Color(s.fill) : null; return }
  const stops = [...g.stops].sort((a, b) => a.offset - b.offset).map((stop) => {
    const color = new paper.Color(stop.color)
    color.alpha = stop.opacity
    return new paper.GradientStop(color, stop.offset)
  })
  const c = box.center, a = (g.angle * Math.PI) / 180
  const half = (Math.abs(box.width * Math.cos(a)) + Math.abs(box.height * Math.sin(a))) / 2
  const dir = new paper.Point(Math.cos(a), Math.sin(a)).multiply(half)
  item.fillColor = {
    gradient: { stops, radial: g.type === 'radial' },
    origin: g.type === 'radial' ? c : c.subtract(dir),
    destination: g.type === 'radial' ? c.add([Math.max(box.width, box.height) / 2, 0]) : c.add(dir)
  } as unknown as paper.Color
}

// One PointText per line (per glyph when letter-spaced), so SVG export keeps the layout.
function makeText(s: Shape): paper.Item {
  const st = s.style ?? defaultStyle, m = measure(s.text ?? '', st)
  const items: paper.PointText[] = []
  m.lines.forEach((line, i) => {
    const left = s.x + (st.align === 'left' ? 0 : st.align === 'center' ? (s.width - m.widths[i]) / 2 : s.width - m.widths[i])
    const parts = st.letterSpacing ? glyphs(line, st) : [{ ch: line, x: 0 }]
    parts.forEach(({ ch, x }) => {
      if (!ch) return
      const t = new paper.PointText({
        point: [left + x, s.y + i * m.lineHeight + st.fontSize * 0.95], content: ch,
        fontFamily: st.fontFamily, fontSize: st.fontSize, fontWeight: st.fontWeight
      })
      paintFill(t, s, boxOf(s))
      t.strokeColor = s.stroke ? new paper.Color(s.stroke) : null
      t.strokeWidth = s.strokeWidth
      items.push(t)
    })
  })
  return new paper.Group(items)
}

export function makeFace(s: Shape): paper.Item {
  const box = boxOf(s)
  const place = (item: paper.Item) => {
    item.rotate(s.rotation, box.center)
    if (s.iso) item.transform(isoMatrix(s.iso, box.center))
    return item
  }
  if (s.facet) return place(facetItem(s))
  if (s.type === 'text') return place(makeText(s))
  const item = makeOutline(s)
  paintFill(item, s, box)
  item.strokeColor = s.stroke ? new paper.Color(s.stroke) : null
  item.strokeWidth = s.strokeWidth
  const image = s.image ? assets.get(s.image) : undefined
  if (!image) return place(item)
  const raster = new paper.Raster(image)
  const cover = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight)
  raster.scale(cover)
  raster.position = box.center
  const mask = item.clone() as paper.PathItem
  mask.fillColor = null
  mask.strokeColor = null
  const clipped = new paper.Group([mask, raster])
  clipped.clipped = true
  item.strokeColor = null
  const border = item.clone()
  border.fillColor = null
  border.strokeColor = s.stroke ? new paper.Color(s.stroke) : null
  return place(new paper.Group([item, clipped, ...(s.stroke ? [border] : [])]))
}

// Layer order, with each frame drawn as a background plus its clipped children.
export function renderShapes(list: Shape[], all: Shape[] = list): paper.Item[] {
  const frames = new Map(all.filter((s) => s.type === 'frame').map((s) => [s.id, s]))
  const listed = new Set(list.map((s) => s.id))
  const clip = (f: Shape, items: paper.Item[]) => {
    const group = new paper.Group([new paper.Path.Rectangle(boxOf(f)), ...items])
    group.clipped = true
    return group
  }
  return list.flatMap((s): paper.Item[] => {
    if (s.hidden) return []
    if (s.type === 'frame') {
      const children = list.filter((c) => c.parent === s.id && !c.hidden).map(makeItem)
      return children.length ? [new paper.Group([makeFace(s), clip(s, children)])] : [makeFace(s)]
    }
    const f = s.parent ? frames.get(s.parent) : undefined
    if (f && listed.has(f.id)) return [] // drawn with its frame
    if (f?.hidden) return []
    return [f ? clip(f, [makeItem(s)]) : makeItem(s)]
  })
}

export function boundsOf(s: Shape) {
  const item = makeItem(s), b = item.bounds.clone()
  item.remove()
  return b
}

export const booleanOps = { Unite: 'unite', Subtract: 'subtract', Intersect: 'intersect', Exclude: 'exclude' } as const

// Bottom layer is the base: Subtract removes everything above it.
export function applyBoolean(op: keyof typeof booleanOps) {
  const { shapes, selected, edit, select } = useStore.getState()
  const list = shapes.filter((s) => selected.includes(s.id) && !s.hidden && s.type !== 'text' && s.type !== 'frame')
  if (list.length < 2) return
  const items = list.map((s) => {
    const item = makeOutline(s)
    item.rotate(s.rotation, boxOf(s).center)
    if (s.iso) item.transform(isoMatrix(s.iso, boxOf(s).center))
    if (item instanceof paper.Path) item.closed = true
    return item
  })
  const out = items.slice(1).reduce((a, b) => a[booleanOps[op]](b, { insert: false }), items[0])
  const d = out.pathData, b = out.bounds
  items.forEach((i) => i.remove())
  if (!d || !b.width || !b.height) return alert(`${op} would leave an empty shape.`)
  const base = list[0], ids = new Set(list.map((s) => s.id))
  const result: Shape = {
    ...base, id: crypto.randomUUID(), type: 'path', name: `${op} ${base.name}`, d, points: undefined,
    x: b.x, y: b.y, width: b.width, height: b.height, rotation: 0, iso: undefined, facet: undefined, radius: undefined,
    fill: base.fill ?? base.stroke
  }
  const top = list[list.length - 1].id
  edit((all) => all.flatMap((s) => (s.id === top ? [result] : ids.has(s.id) ? [] : [s])))
  select([result.id])
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// The selection, or every visible layer when nothing is selected.
// A single selected frame exports at exactly its own size.
export function artworkSVG() {
  const { shapes, selected } = useStore.getState()
  const ids = expand(shapes, selected)
  const list = shapes.filter((s) => !s.hidden && (!selected.length || ids.has(s.id)))
  if (!list.length) return null
  const only = selected.length === 1 ? list.find((s) => s.id === selected[0] && s.type === 'frame') : undefined
  const group = new paper.Group(renderShapes(list, shapes))
  if (!group.children.length) { group.remove(); return null }
  const b = only ? boxOf(only) : group.strokeBounds
  const node = group.exportSVG({ precision: 2 }) as SVGElement
  group.remove()
  ;[node, ...Array.from(node.querySelectorAll('*'))].forEach((n) =>
    ['style', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset'].forEach((a) => n.removeAttribute(a)))
  const n = (v: number) => Math.round(v * 100) / 100
  // gradients and clips make Paper wrap the result in its own <svg>; keep only its contents
  const nodes = node.nodeName === 'svg' ? Array.from(node.childNodes) : [node]
  const body = nodes.map((c) => new XMLSerializer().serializeToString(c)).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${n(b.width)}" height="${n(b.height)}" viewBox="${[b.x, b.y, b.width, b.height].map(n).join(' ')}">${body}</svg>`
  return { svg, x: b.x, y: b.y, width: b.width, height: b.height, name: only?.name }
}
