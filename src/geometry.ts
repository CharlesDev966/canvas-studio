import paper from 'paper'
import { facetItem } from './facet'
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
  if (!e || e.depth <= 0 || e.count < 1) return face
  const slices: paper.Item[] = []
  for (let i = e.count; i > 0; i--) {
    const copy = s.facet ? makeFace({ ...s, facet: undefined }) : face.clone()
    const f = 0.65 - 0.2 * (i / e.count) // farther is darker
    if (copy.fillColor) copy.fillColor = shade(copy.fillColor, f)
    if (copy.strokeColor) copy.strokeColor = shade(copy.strokeColor, f)
    copy.translate(new paper.Point({ length: (e.depth * i) / e.count, angle: e.angle }))
    slices.push(copy)
  }
  return new paper.Group([...slices, face])
}

export function makeFace(s: Shape): paper.Item {
  const box = new paper.Rectangle(s.x, s.y, Math.max(s.width, 0.1), Math.max(s.height, 0.1))
  if (s.facet) {
    const group = facetItem(s)
    group.rotate(s.rotation, box.center)
    if (s.iso) group.transform(isoMatrix(s.iso, box.center))
    return group
  }
  let item: paper.Item
  if (s.type === 'rectangle') item = new paper.Path.Rectangle(box)
  else if (s.type === 'ellipse') item = new paper.Path.Ellipse(box)
  else if (s.type === 'path') {
    item = new paper.CompoundPath(s.d!)
    item.fillRule = 'evenodd'
    item.bounds = box
  } else if (s.type === 'pen') {
    item = new paper.Path({
      segments: s.points!.map((p) => [s.x + p.x * s.width, s.y + p.y * s.height]),
      strokeCap: 'round', strokeJoin: 'round'
    })
  } else {
    item = new paper.PointText({ point: [0, 0], content: s.text || ' ', fontSize: 24 })
    item.bounds = box
  }
  item.fillColor = s.fill ? new paper.Color(s.fill) : null
  item.strokeColor = s.stroke ? new paper.Color(s.stroke) : null
  item.strokeWidth = s.strokeWidth
  item.rotate(s.rotation, box.center)
  if (s.iso) item.transform(isoMatrix(s.iso, box.center))
  return item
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
  const list = shapes.filter((s) => selected.includes(s.id) && !s.hidden && s.type !== 'text')
  if (list.length < 2) return
  const items = list.map((s) => {
    const item = makeFace({ ...s, facet: undefined }) as paper.PathItem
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
    x: b.x, y: b.y, width: b.width, height: b.height, rotation: 0, iso: undefined, facet: undefined,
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
export function artworkSVG() {
  const { shapes, selected } = useStore.getState()
  const list = shapes.filter((s) => !s.hidden && (!selected.length || selected.includes(s.id)))
  if (!list.length) return null
  const group = new paper.Group(list.map(makeItem))
  const b = group.strokeBounds
  const node = group.exportSVG({ precision: 2 }) as SVGElement
  group.remove()
  ;[node, ...Array.from(node.querySelectorAll('*'))].forEach((n) =>
    ['style', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset'].forEach((a) => n.removeAttribute(a)))
  const n = (v: number) => Math.round(v * 100) / 100
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n(b.width)}" height="${n(b.height)}" viewBox="${[b.x, b.y, b.width, b.height].map(n).join(' ')}">${new XMLSerializer().serializeToString(node)}</svg>`
  return { svg, x: b.x, y: b.y, width: b.width, height: b.height }
}
