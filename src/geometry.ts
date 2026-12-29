import paper from 'paper'
import { facetItem } from './facet'
import { pathOf, absolute, read } from './pen'
import { roundSub, radiusOf } from './corners'
import { compounds } from './compound'
import { useStore, Shape, Plane } from './store'
import { cssFamily } from './googleFonts'
import { paintAura, grainCanvas } from './aura'
import { fillGradient, settleGradient, localiseTextGradients, paint } from './gradient'

export const hasAura = (s: Shape) => !!s.aura && !!s.fill && !s.facet && ['rectangle', 'ellipse', 'path', 'pen', 'frame'].includes(s.type)

// 30° isometric projections [a, b, c, d], applied about the shape's centre
const k = Math.cos(Math.PI / 6)
const planes: Record<Plane, [number, number, number, number]> = {
  top: [k, 0.5, -k, 0.5], left: [k, 0.5, 0, 1], right: [k, -0.5, 0, 1]
}
export const isoMatrix = (plane: Plane, c: paper.Point) =>
  new paper.Matrix().translate(c).append(new paper.Matrix(...planes[plane], 0, 0)).translate(c.multiply(-1))

// Box space to canvas: shear, then rotation, then the isometric plane, all about the centre
export function shapeMatrix(s: Shape) {
  const c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2)
  const m = s.iso ? isoMatrix(s.iso, c) : new paper.Matrix()
  m.rotate(s.rotation, c)
  if (s.shear) m.translate(c).append(new paper.Matrix(1, 0, -Math.tan(s.shear * Math.PI / 180), 1, 0, 0)).translate(c.multiply(-1))
  return m
}

const shade = (c: paper.Color, f: number) => new paper.Color(c.red * f, c.green * f, c.blue * f, c.alpha)

// The front face plus darker copies stacked behind it
function projector(s: Shape) {
  const a = (s.tiltX ?? 0) * Math.PI / 180, b = (s.tiltY ?? 0) * Math.PI / 180
  const c = new paper.Point(s.x + s.width / 2, s.y + s.height / 2), eye = 2 * Math.max(s.width, s.height, 1)
  return (p: paper.Point) => {
    const d = p.subtract(c), z = d.x * Math.sin(b)
    const k = eye / Math.max(eye * 0.2, eye + d.y * Math.sin(a) + z * Math.cos(a))
    return c.add(new paper.Point(d.x * Math.cos(b) * k, (d.y * Math.cos(a) - z * Math.sin(a)) * k))
  }
}

const onlyPaths = (i: paper.Item): boolean => i instanceof paper.Path || (!!i.children && i.children.every(onlyPaths))

// Text and images can't be bent point by point, so warp their pixels as a mesh of triangles
function warp(item: paper.Item, s: Shape): paper.Item {
  const flat = item.rasterize({ resolution: 144, insert: false }), src = flat.canvas, box = flat.bounds, project = projector(s)
  const N = 12, grid = Array.from({ length: N + 1 }, (_, j) => Array.from({ length: N + 1 }, (_, i) => ({
    from: new paper.Point(src.width * i / N, src.height * j / N),
    to: project(box.topLeft.add(new paper.Point(box.width * i / N, box.height * j / N)))
  })))
  const all = grid.flat(), xs = all.map((v) => v.to.x), ys = all.map((v) => v.to.y)
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.ceil(w * 2)); out.height = Math.max(1, Math.ceil(h * 2))
  const ctx = out.getContext('2d')!
  const triangle = (v: typeof all) => {
    const to = v.map((q) => new paper.Point((q.to.x - x) * 2, (q.to.y - y) * 2)), f = v.map((q) => q.from)
    const mid = to[0].add(to[1]).add(to[2]).divide(3)
    ctx.save(); ctx.beginPath()
    to.forEach((p) => { const e = p.add(p.subtract(mid).normalize(0.7)); ctx.lineTo(e.x, e.y) })
    ctx.clip()
    const source = new paper.Matrix(f[1].x - f[0].x, f[1].y - f[0].y, f[2].x - f[0].x, f[2].y - f[0].y, f[0].x, f[0].y)
    const target = new paper.Matrix(to[1].x - to[0].x, to[1].y - to[0].y, to[2].x - to[0].x, to[2].y - to[0].y, to[0].x, to[0].y)
    const m = target.append(source.inverted())
    ctx.transform(m.a, m.b, m.c, m.d, m.tx, m.ty)
    ctx.drawImage(src, 0, 0); ctx.restore()
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i], d = grid[j + 1][i + 1]
    triangle([a, b, c]); triangle([b, d, c])
  }
  const result = new paper.Raster(out)
  result.bounds = new paper.Rectangle(x, y, w, h)
  item.remove()
  return result
}

// Perspective rotation of vectors: flatten curves, then project each point
function tilt(item: paper.Item, s: Shape) {
  if (item.children) return item.children.forEach((c) => tilt(c, s))
  if (!(item instanceof paper.Path)) return
  item.flatten(0.5)
  const project = projector(s)
  item.segments.forEach((seg) => { seg.point = project(seg.point) })
}

const tint = (hex: string, alpha: number) => { const c = new paper.Color(hex); c.alpha = alpha; return c }

function castShadow(item: paper.Item, s: Shape) {
  item.shadowColor = tint(s.shadowColor ?? '#000000', (s.shadowAlpha ?? 35) / 100)
  item.shadowBlur = s.shadow!
  item.shadowOffset = new paper.Point(s.shadowX ?? 0, s.shadowY ?? s.shadow! / 3)
}

// Paper allows one shadow per item, so the glow is cast by a copy underneath
function withGlow(item: paper.Item, glow: NonNullable<Shape['glow']>) {
  const halo = item.clone({ insert: false })
  halo.shadowColor = tint(glow.color, glow.intensity / 100)
  halo.shadowBlur = glow.radius
  halo.shadowOffset = new paper.Point(0, 0)
  const group = new paper.Group()
  group.addChildren([halo, item])
  return group
}

export function makeItem(s: Shape): paper.Item {
  let item = solid(s)
  if (s.tiltX || s.tiltY) {
    if (onlyPaths(item)) tilt(item, s)
    else item = warp(item, s)
  }
  if (s.shadow) {
    // an aura is a stack of layers: only its unclipped backing casts the shadow
    const caster = hasAura(s) && !s.extrude && item.children ? item.children[0] : item
    castShadow(caster, s)
  }
  if (s.glow) item = withGlow(item, s.glow)
  if (s.blur) {
    const sharp = item.rasterize({ resolution: 144, insert: false }), pad = s.blur * 6
    const out = document.createElement('canvas')
    out.width = sharp.canvas.width + pad * 2; out.height = sharp.canvas.height + pad * 2
    const ctx = out.getContext('2d')!
    ctx.filter = `blur(${s.blur * 2}px)`
    ctx.drawImage(sharp.canvas, pad, pad)
    const soft = new paper.Raster(out)
    soft.bounds = sharp.bounds.expand(pad)
    item.remove()
    item = soft
  }
  item.opacity = (s.opacity ?? 100) / 100
  item.blendMode = s.blend ?? 'normal'
  if (s.soft) item.data.soft = s.soft
  return item
}

function solid(s: Shape): paper.Item {
  const face = makeFace(s), e = s.extrude
  if (!e || e.depth <= 0 || e.count < 1) return face
  const slices: paper.Item[] = []
  for (let i = e.count; i > 0; i--) {
    const copy = s.facet || s.aura ? makeFace({ ...s, facet: undefined, aura: undefined }) : face.clone()
    const f = 0.65 - 0.2 * (i / e.count) // farther is darker
    if (s.gradient && s.fill) copy.fillColor = new paper.Color(s.fill)
    if (copy.fillColor) copy.fillColor = shade(copy.fillColor, f)
    if (copy.strokeColor) copy.strokeColor = shade(copy.strokeColor, f)
    copy.translate(new paper.Point({ length: (e.depth * i) / e.count, angle: e.angle }))
    slices.push(copy)
  }
  return new paper.Group([...slices, face])
}

export const images = new Map<string, HTMLImageElement>()

// Which frame holds each shape: the topmost one under its centre
export function owners(all: Shape[]) {
  const frames = all.filter((s) => s.type === 'frame').reverse(), map = new Map<string, Shape>()
  for (const s of all) {
    if (s.type === 'frame') continue
    const f = frames.find((f) => new paper.Rectangle(f.x, f.y, f.width, f.height).contains(new paper.Point(s.x + s.width / 2, s.y + s.height / 2)))
    if (f) map.set(s.id, f)
  }
  return map
}

export const withKids = (all: Shape[], ids: string[]) => {
  const own = owners(all)
  return all.filter((s) => ids.includes(s.id) || ids.includes(own.get(s.id)?.id ?? '') || ids.includes(s.clipTo ?? '')).map((s) => s.id)
}

// Members combined bottom to top, painted with the bottom one's style
export function compoundItem(members: Shape[]): paper.Item {
  const faces = members.map((m) => {
    const item = makeFace({ ...m, facet: undefined, aura: undefined }) as paper.PathItem
    if (item instanceof paper.Path) item.closed = true
    return item
  })
  const base = members[0], style = faces[0]
  const out = faces.slice(1).reduce<paper.PathItem>((a, b) => a[booleanOps[base.compound!]](b, { insert: false }), faces[0].clone({ insert: false }))
  paper.project.activeLayer.addChild(out)
  out.fillColor = style.fillColor
  out.strokeColor = style.strokeColor
  out.strokeWidth = style.strokeWidth
  out.strokeCap = style.strokeCap
  out.strokeJoin = style.strokeJoin
  faces.forEach((f) => f.remove())
  if (base.shadow) {
    castShadow(out, base)
  }
  const lit = base.glow ? withGlow(out, base.glow) : out
  lit.opacity = (base.opacity ?? 100) / 100
  lit.blendMode = base.blend ?? 'normal'
  return lit
}

// One damaged layer must never blank the whole canvas
function safeItem(s: Shape, members?: Shape[]): paper.Item {
  try {
    if (members && members.length > 1) return compoundItem(members)
    if (![s.x, s.y, s.width, s.height, s.rotation].every(Number.isFinite)) throw new Error('invalid numbers')
    return makeItem(s)
  } catch (error) {
    console.warn('Skipped a layer that could not be drawn:', s.name, error)
    return new paper.Group()
  }
}

export function render(all: Shape[], only = all.map((s) => s.id)): paper.Item[] {
  const own = owners(all), visible = (s: Shape) => !s.hidden && !own.get(s.id)?.hidden
  const merged = compounds(all.filter(visible))
  // asking for one member of a compound draws the whole compound, once, at its top member
  const top = new Map<string, Shape[]>()
  for (const members of merged.values()) if (members.some((m) => only.includes(m.id))) top.set(members[members.length - 1].id, members)
  const list = all.filter((s) => top.has(s.id) || (only.includes(s.id) && visible(s) && !(s.compound && merged.has(s.group!))))
  const clippedIn = (s: Shape) => list.find((p) => p.id === s.clipTo && p !== s)
  const draw = (s: Shape): paper.Item => {
    const item = safeItem(s, top.get(s.id)), inside = list.filter((c) => clippedIn(c) === s)
    if (!inside.length) return item
    const mask = makeFace({ ...s, aura: undefined, facet: undefined })
    return new paper.Group({ children: [item, new paper.Group({ children: [mask, ...inside.map(draw)], clipped: true })] })
  }
  return list.filter((s) => !list.includes(own.get(s.id)!) && !clippedIn(s)).map((s) => s.type !== 'frame' ? draw(s) : new paper.Group({
    children: [new paper.Path.Rectangle(new paper.Rectangle(s.x, s.y, s.width, s.height)), draw(s), ...list.filter((c) => own.get(c.id) === s && !clippedIn(c)).map(draw)],
    clipped: true
  }))
}

const ruler = document.createElement('canvas').getContext('2d')!

// Laid out by hand so letter spacing also survives SVG export
// Where each glyph of text on a path sits
export function alongPath(s: Shape) {
  const o = s.onPath!, size = s.size ?? 24, gap = s.spacing ?? 0
  const path = new paper.Path(o.d)
  path.scale(s.width / o.w || 1, s.height / o.h || 1, new paper.Point(0, 0))
  path.translate(new paper.Point(s.x, s.y))
  if (o.flip) path.reverse()
  const len = path.length, at = (t: number) => (o.flip ? 1 - t : t) * len
  const from = at(o.flip ? o.end : o.start), room = ((o.end - o.start + 1) % 1 || 1) * len
  ruler.font = `${s.weight ?? 400} ${size}px ${cssFamily(s.font ?? 'sans-serif')}`
  let x = 0
  const out = Array.from((s.text ?? '').replace(/\n/g, ' ')).flatMap((c) => {
    const w = ruler.measureText(c).width, mid = x + w / 2
    x += w + gap
    if (mid > room || (!path.closed && from + mid > len)) return []
    const d = (from + mid) % len, t = path.getTangentAt(d), n = new paper.Point(t.y, -t.x)
    return [{ c, w, angle: t.angle, point: path.getPointAt(d).add(n.multiply(s.baseline ?? 0)) }]
  })
  path.remove()
  return out
}

export function textItem(s: Shape): paper.Item {
  const family = cssFamily(s.font ?? 'sans-serif'), weight = s.weight ?? 400, size = s.size ?? 24, lead = size * (s.lineHeight ?? 1.2), gap = s.spacing ?? 0
  if (s.onPath) return new paper.Group(alongPath(s).map(({ c, w, angle, point }) => {
    const glyph = new paper.PointText({ point: point.subtract([w / 2, 0]), content: c, fontSize: size, fontFamily: family, fontWeight: weight })
    glyph.rotate(angle, point)
    return glyph
  }))
  ruler.font = `${weight} ${size}px ${family}`
  const at = (content: string, x: number, y: number) =>
    new paper.PointText({ point: [x, y], content, fontSize: size, fontFamily: family, fontWeight: weight, leading: lead })
  const parts = (s.text || ' ').split('\n').flatMap((line, row) => {
    const chars = Array.from(line)
    const shift = -(ruler.measureText(line).width + gap * Math.max(0, chars.length - 1)) * ({ left: 0, center: 0.5, right: 1 }[s.align ?? 'left'])
    if (!gap) return line ? [at(line, shift, row * lead)] : []
    return chars.map((c, i) => at(c, shift + ruler.measureText(chars.slice(0, i).join('')).width + i * gap, row * lead))
  })
  return parts.length === 1 ? parts[0] : new paper.Group(parts.length ? parts : [at(' ', 0, 0)])
}

export function textSize(s: Shape) {
  const item = textItem(s), size = item.bounds.size.clone()
  item.remove()
  return size
}

// Replaces the sharp outline with its live corners
function withCorners(item: paper.Item, s: Shape): paper.Item {
  const data = s.type === 'pen' ? s.nodes?.map((n) => n.slice(6)) : s.extras
  if (!data?.some((e) => e[1] > 0)) return item
  const paths = (item instanceof paper.CompoundPath ? item.children : [item]) as paper.Path[]
  let k = 0
  const rounded = paths.filter((p) => p.segments.length > 1).map((p) => {
    const sub = { closed: p.closed, nodes: read(p).map((n) => [...n, ...(data[k++] ?? [])]) }
    const out = roundSub(sub)
    return pathOf(out.nodes, out.closed)
  })
  item.remove()
  if (rounded.length === 1) return rounded[0]
  const compound = new paper.CompoundPath({ children: rounded })
  compound.fillRule = s.fillRule ?? 'evenodd'
  return compound
}

// `sharp` skips live corners, for editing the underlying nodes
export function makeFace(s: Shape, sharp = false): paper.Item {
  if (s.type === 'image') {
    const box = new paper.Rectangle(s.x, s.y, Math.max(s.width, 1), Math.max(s.height, 1))
    const raster = new paper.Raster(images.get(s.image!)!)
    raster.bounds = box
    let item: paper.Item = raster
    const m = s.mask
    if (m) {
      const clip = makeFace({ ...m, aura: undefined, x: s.x + m.x * s.width, y: s.y + m.y * s.height, width: m.width * s.width, height: m.height * s.height })
      item = new paper.Group({ children: [clip, raster], clipped: true })
    }
    item.transform(shapeMatrix({ ...s, iso: undefined }))
    return item
  }
  const box = new paper.Rectangle(s.x, s.y, Math.max(s.width, 0.1), Math.max(s.height, 0.1))
  if (s.facet) {
    const group = facetItem(s)
    group.transform(shapeMatrix(s))
    return group
  }
  let item: paper.Item
  if (s.type === 'rectangle' || s.type === 'frame') item = s.radius ? new paper.Path.Rectangle(box, new paper.Size(Math.min(s.radius, box.width / 2, box.height / 2), Math.min(s.radius, box.width / 2, box.height / 2))) : new paper.Path.Rectangle(box)
  else if (s.type === 'ellipse') item = new paper.Path.Ellipse(box)
  else if (s.type === 'path') {
    item = new paper.CompoundPath(s.d!)
    item.fillRule = s.fillRule ?? 'evenodd'
    item.bounds = box
  } else if (s.type === 'pen' && s.nodes) {
    item = pathOf(absolute(s), s.closed)
  } else if (s.type === 'pen') {
    item = new paper.Path({
      segments: s.points!.map((p) => [s.x + p.x * s.width, s.y + p.y * s.height]),
    })
  } else {
    item = textItem(s)
    if (!s.onPath) { item.bounds = box; item.translate(new paper.Point(0, -(s.baseline ?? 0))) }
  }
  if (!sharp && (s.type === 'pen' || s.type === 'path')) item = withCorners(item, s)
  item.fillColor = s.fill ? new paper.Color(s.fill) : null
  if (s.fill && s.gradient) {
    // extruded sides and other flat copies still need a plain colour underneath
    item.fillColor = paint(s.fill, 1)
    fillGradient(item, s)
  }
  item.strokeColor = s.stroke ? new paper.Color(s.stroke) : null
  item.strokeWidth = s.strokeWidth
  if (s.type !== 'text') {
    item.strokeCap = s.cap ?? (s.type === 'pen' ? 'round' : 'butt')
    item.strokeJoin = s.join ?? (s.type === 'pen' ? 'round' : 'miter')
  }
  if (hasAura(s)) item = auraFace(item as paper.PathItem, s)
  item.transform(shapeMatrix(s))
  if (s.fill && s.gradient) settleGradient(item, s)
  return item
}

// Backing, then the aura clipped to the outline, then the stroke on top
function auraFace(path: paper.PathItem, s: Shape): paper.Item {
  const a = s.aura!, bounds = path.bounds.clone()
  const backing = path.clone() as paper.PathItem
  backing.fillColor = new paper.Color(a.base)
  backing.strokeColor = null
  const clip = path.clone() as paper.PathItem
  clip.fillColor = null
  clip.strokeColor = null
  const box = new paper.Rectangle(s.x, s.y, Math.max(s.width, 0.1), Math.max(s.height, 0.1)).unite(bounds)
  const layers = paintAura(paper as unknown as paper.PaperScope, a, box)
  if (a.grain > 0) {
    const grain = new paper.Raster(grainCanvas(Math.ceil(box.width), Math.ceil(box.height)))
    grain.bounds = box
    grain.opacity = a.grain / 100
    layers.push(grain)
  }
  const fill = new paper.Group({ children: [clip, ...layers], clipped: true })
  path.fillColor = null
  return new paper.Group([backing, fill, path])
}

export function boundsOf(s: Shape) {
  const item = solid({ ...s, aura: undefined }), b = item.bounds.clone()
  item.remove()
  return b
}

export const booleanOps = { Unite: 'unite', Subtract: 'subtract', Intersect: 'intersect', Exclude: 'exclude' } as const

// Bottom layer is the base: Subtract removes everything above it.
export function applyBoolean(op: keyof typeof booleanOps, keep = false) {
  const { shapes, selected, edit, select } = useStore.getState()
  const list = shapes.filter((s) => selected.includes(s.id) && !s.hidden && !['text', 'image', 'frame'].includes(s.type))
  if (list.length < 2) return
  if (keep) {
    // a compound: the originals stay as layers and are merged only when drawn
    const group = crypto.randomUUID(), ids = new Set(list.map((s) => s.id)), top = list[list.length - 1].id
    edit((all) => all.flatMap((s) => (s.id === top ? list.map((m) => ({ ...m, group, compound: op })) : ids.has(s.id) ? [] : [s])))
    select([...ids])
    return
  }
  // an existing compound takes part as the shape it shows, not as its separate members
  const merged = compounds(list), done = new Set<string>()
  const items = list.flatMap((s) => {
    const members = s.compound ? merged.get(s.group!) : undefined
    if (members && done.has(s.group!)) return []
    if (members) done.add(s.group!)
    const item = (members && members.length > 1 ? compoundItem(members) : makeFace({ ...s, facet: undefined, aura: undefined })) as paper.PathItem
    if (item instanceof paper.Path) item.closed = true
    return [item]
  })
  if (items.length < 2) return items.forEach((i) => i.remove())
  const out = items.slice(1).reduce((a, b) => a[booleanOps[op]](b, { insert: false }), items[0])
  const d = out.pathData, b = out.bounds
  items.forEach((i) => i.remove())
  if (!d || !b.width || !b.height) return alert(`${op} would leave an empty shape.`)
  const base = list[0], ids = new Set(list.map((s) => s.id))
  const result: Shape = {
    ...base, id: crypto.randomUUID(), type: 'path', name: `${op} ${base.name}`, d, points: undefined,
    nodes: undefined, extras: undefined, compound: undefined, group: undefined, radius: undefined, shear: undefined,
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
export function artworkSVG(region?: { shapes: Shape[]; ids: string[]; box: { x: number; y: number; w: number; h: number } }) {
  const { shapes, selected: picked } = region ? { shapes: region.shapes, selected: region.ids } : useStore.getState()
  const list = shapes.filter((s) => !s.hidden && (region ? picked.includes(s.id) : !picked.length || picked.includes(s.id)))
  if (!list.length) return null
  const ids = withKids(shapes, list.map((s) => s.id))
  // blur stays vector in SVG: draw those layers sharp and filter them
  const group = new paper.Group(render(shapes.map((s) => s.blur ? { ...s, blur: 0, soft: s.blur } : s), ids))
  // leave room for effects that reach past the outline
  const reach = Math.max(0, ...shapes.filter((s) => ids.includes(s.id)).map((s) => Math.max(
    s.shadow ? s.shadow + Math.max(Math.abs(s.shadowX ?? 0), Math.abs(s.shadowY ?? s.shadow / 3)) : 0, s.glow?.radius ?? 0, (s.blur ?? 0) * 3)))
  const b = region ? new paper.Rectangle(region.box.x, region.box.y, region.box.w, region.box.h) : group.strokeBounds.expand(reach * 2)
  const rendered = withKids(shapes, list.map((s) => s.id))
  const texts = shapes.filter((s) => s.type === 'text' && rendered.includes(s.id))
  localiseTextGradients(group)
  const effects = tagEffects(group)
  const node = group.exportSVG({ precision: 2 }) as SVGElement
  group.remove()
  // inside a clipPath the winding rule is read from clip-rule, not fill-rule
  node.querySelectorAll('clipPath [fill-rule]').forEach((n) => n.setAttribute('clip-rule', n.getAttribute('fill-rule')!))
  ;[node, ...Array.from(node.querySelectorAll('*'))].forEach((n) =>
    ['style', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'data-paper-data'].forEach((a) => n.removeAttribute(a)))
  const defs = applyEffects(node, effects, b)
  const n = (v: number) => Math.round(v * 100) / 100
  // with gradients or clips Paper wraps the art in a second <svg>, which would cut it off at 0..width
  const inner = (node.nodeName === 'svg' ? Array.from(node.childNodes) : [node]).map((c) => new XMLSerializer().serializeToString(c)).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n(b.width)}" height="${n(b.height)}" viewBox="${[b.x, b.y, b.width, b.height].map(n).join(' ')}">${defs}<g style="isolation:isolate">${inner}</g></svg>`
  return { svg, texts, shapes, ids, background: false, x: b.x, y: b.y, width: b.width, height: b.height }
}

type Effect = { blend: string; soft?: number; shadow?: { color: string; alpha: number; blur: number; x: number; y: number } }

// Name every item that has an effect, so it can be found again in the SVG
function tagEffects(root: paper.Item) {
  const found = new Map<string, Effect>()
  const visit = (item: paper.Item) => {
    const container = item instanceof paper.Group || item instanceof paper.Layer
    const colour = !container && !item.clipMask ? item.shadowColor : null
    const effect: Effect = {
      blend: item.blendMode, soft: item.data.soft,
      shadow: colour && colour.alpha > 0 ? { color: colour.toCSS(true), alpha: colour.alpha, blur: item.shadowBlur, x: item.shadowOffset.x, y: item.shadowOffset.y } : undefined
    }
    if (effect.blend !== 'normal' || effect.soft || effect.shadow) {
      item.name = `fx${found.size}`
      found.set(item.name, effect)
    }
    if (container) item.children.forEach(visit)
  }
  visit(root)
  return found
}

// Wrappers carry the filters, so an item's own transform cannot rotate or scale them
function applyEffects(root: SVGElement, effects: Map<string, Effect>, area: paper.Rectangle) {
  const filters: string[] = []
  const region = `filterUnits="userSpaceOnUse" x="${area.x - area.width}" y="${area.y - area.height}" width="${area.width * 3}" height="${area.height * 3}" color-interpolation-filters="sRGB"`
  for (const node of [root, ...Array.from(root.querySelectorAll('[id]'))]) {
    const id = node.getAttribute('id') ?? '', effect = effects.get(id)
    if (!effect) continue
    let outer = node
    const wrap = (name: string, value: string) => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      outer.replaceWith(g)
      g.appendChild(outer)
      g.setAttribute(name, value)
      outer = g
    }
    const filter = (kind: string, body: string) => {
      filters.push(`<filter id="${id}-${kind}" ${region}>${body}</filter>`)
      wrap('filter', `url(#${id}-${kind})`)
    }
    const s = effect.shadow
    if (s) filter('shadow', `<feDropShadow dx="${s.x}" dy="${s.y}" stdDeviation="${s.blur / 2}" flood-color="${s.color}" flood-opacity="${s.alpha}"/>`)
    if (effect.soft) filter('blur', `<feGaussianBlur stdDeviation="${effect.soft}"/>`)
    if (effect.blend !== 'normal') wrap('style', `mix-blend-mode:${effect.blend}`)
  }
  return filters.length ? `<defs>${filters.join('')}</defs>` : ''
}

// Draws the layers with Paper itself, exactly as on screen, at any scale
export function rasterise(shapes: Shape[], ids: string[], box: { x: number; y: number }, width: number, height: number, scale: number) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  canvas.setAttribute('hidpi', 'off') // the scale asked for is the only scale
  const before = paper.project, project = new paper.Project(canvas)
  try {
    project.activate()
    project.view.viewSize = new paper.Size(width, height)
    project.view.matrix = new paper.Matrix(scale, 0, 0, scale, -box.x * scale, -box.y * scale)
    render(shapes, ids)
    project.view.update()
    const out = Object.assign(document.createElement('canvas'), { width, height })
    out.getContext('2d', { willReadFrequently: true })!.drawImage(canvas, 0, 0, width, height)
    return out
  } finally {
    project.remove()
    before.activate()
  }
}
