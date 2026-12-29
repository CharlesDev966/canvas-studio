import paper from 'paper'
import { useStore, Shape } from '../../store'
import { images, render } from '../../geometry'
import { canOutline, outline } from '../../fontTools'
import { renderScene } from './render'
import { defaults, Scene3D } from './scene'

export const extrudable = (s: Shape) => !s.hidden && s.type !== 'image' && s.type !== 'frame'

// Turns the selected vector layers into one 3D layer. The originals are hidden, not deleted.
export async function convertSelection() {
  const { shapes, selected } = useStore.getState()
  const sources = shapes.filter((s) => selected.includes(s.id) && extrudable(s))
  if (!sources.length) throw new Error('Select a shape, path or text on the canvas first.')
  const parts: { d: string; rule: string }[] = []
  let bounds: paper.Rectangle | null = null
  const compounded = new Set<string>()
  for (const source of sources) {
    // a compound goes in once, as the shape it shows
    if (source.compound && source.group) {
      if (compounded.has(source.group)) continue
      compounded.add(source.group)
    }
    const members = source.compound ? shapes.filter((m) => m.group === source.group && !m.hidden) : []
    if (source.type === 'text' && !canOutline(source.font)) throw new Error('3D text needs a Google or uploaded font.')
    const s = source.type === 'text' ? await outline(source) : source
    const [item] = render((members.length > 1 ? members : [s]).map((m) => ({ ...m, facet: undefined, extrude: undefined })))
    const found = item instanceof paper.Group ? item.getItems({ match: (i: paper.Item) => i instanceof paper.CompoundPath || (i instanceof paper.Path && !(i.parent instanceof paper.CompoundPath)) }) : [item]
    for (const path of found) {
      const d = (path as paper.PathItem).pathData
      if (!d) continue
      parts.push({ d, rule: s.fillRule ?? 'evenodd' })
      bounds = bounds ? bounds.unite(path.bounds) : path.bounds.clone()
    }
    item.remove()
  }
  if (!bounds) throw new Error('There is no outline to extrude.')

  const colour = [sources[0].fill, sources[0].stroke].find((c) => typeof c === 'string' && c.startsWith('#'))
  const scene: Scene3D = { ...defaults, model: 'Extruded', rx: 10, ry: 25, color: (colour as string) ?? defaults.color, extrude: { parts, style: 'rounded', depth: 24, bevel: 6, segments: 8 } }
  const img = new Image()
  img.src = await renderScene(scene)
  await img.decode()
  const image = crypto.randomUUID(), id = crypto.randomUUID()
  images.set(image, img)
  const side = Math.max(bounds.width, bounds.height) * 1.35
  const layer: Shape = { id, type: 'image', name: `3D ${sources[0].name}`, x: bounds.center.x - side / 2, y: bounds.center.y - side / 2, width: side, height: side, rotation: 0, fill: null, stroke: null, strokeWidth: 0, image, scene }
  const hide = new Set(sources.map((s) => s.id))
  useStore.getState().edit((all) => [...all.map((s) => (hide.has(s.id) ? { ...s, hidden: true } : s)), layer])
  useStore.setState({ selected: [id] })
}
