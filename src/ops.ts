import type { Shape } from './store'

export const framePresets = [
  { name: 'Instagram Post', width: 1080, height: 1080 },
  { name: 'App Store Screenshot', width: 1290, height: 2796 },
  { name: 'Card', width: 800, height: 600 }
]

// Frames bring their children along; groups come whole.
export function expand(shapes: Shape[], ids: string[]) {
  const set = new Set(ids)
  shapes.forEach((s) => { if (s.parent && set.has(s.parent)) set.add(s.id) })
  return set
}

export function withGroups(shapes: Shape[], ids: string[]) {
  const groups = new Set(shapes.filter((s) => ids.includes(s.id) && s.group).map((s) => s.group))
  return shapes.filter((s) => ids.includes(s.id) || (s.group && groups.has(s.group))).map((s) => s.id)
}

// Copies with fresh ids; parent and group links point at the copies.
export function cloneShapes(list: Shape[]): Shape[] {
  const ids = new Map(list.map((s) => [s.id, crypto.randomUUID() as string]))
  const groups = new Map<string, string>()
  return list.map((s) => {
    if (s.group && !groups.has(s.group)) groups.set(s.group, crypto.randomUUID())
    return { ...structuredClone(s), id: ids.get(s.id)!, parent: s.parent && (ids.get(s.parent) ?? s.parent), group: s.group && groups.get(s.group) }
  })
}

const inside = (f: Shape, s: Shape) => {
  const x = s.x + s.width / 2, y = s.y + s.height / 2
  return x >= f.x && x <= f.x + f.width && y >= f.y && y <= f.y + f.height
}

// A shape belongs to the topmost visible frame that contains its centre.
export function reparent(shapes: Shape[], ids: Set<string>): Shape[] {
  const frames = shapes.filter((s) => s.type === 'frame' && !s.hidden).reverse()
  return shapes.map((s) => {
    if (!ids.has(s.id) || s.type === 'frame') return s
    // children travelling with their frame stay in it
    if (s.parent && ids.has(s.parent)) return s
    const parent = frames.find((f) => inside(f, s))?.id
    return parent === s.parent ? s : { ...s, parent }
  })
}
