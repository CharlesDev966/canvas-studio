import paper from 'paper'
import { useStore, type Shape } from '../store'
import { useBoard } from '../board'
import { boundsOf, owners, textSize, withKids } from '../geometry'

export function patchShape(id: string, patch: Partial<Shape>, key?: string) {
  useStore.getState().edit((all) => {
    const s = all.find((i) => i.id === id)
    if (!s) return all
    let next = patch
    // resize the text box with its layout so letters are never squashed
    if (s.type === 'text' && ['text', 'font', 'weight', 'lineHeight', 'spacing', 'size', 'align'].some((k) => k in next)) {
      const old = textSize(s), size = textSize({ ...s, ...next })
      next = { ...next, width: s.width * size.width / old.width, height: s.height * size.height / old.height }
    }
    // moving a frame by number carries its contents
    const kids = s.type === 'frame' ? withKids(all, [s.id]) : []
    const dx = (next.x ?? s.x) - s.x, dy = (next.y ?? s.y) - s.y
    return all.map((i) => i.id === id ? { ...i, ...next } : kids.includes(i.id) ? { ...i, x: i.x + dx, y: i.y + dy } : i)
  }, key ?? id + Object.keys(patch))
}

export const alignments = ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const

// Several objects align to each other; one aligns to its frame or the page. Groups move as one.
export function align(to: typeof alignments[number]) {
  const { shapes, selected, edit } = useStore.getState()
  const units = new Map<string, { ids: string[]; box: paper.Rectangle }>()
  for (const s of shapes.filter((s) => selected.includes(s.id) && !s.locked && !s.hidden)) {
    const key = s.group ?? s.id, box = boundsOf(s), unit = units.get(key)
    if (unit) { unit.ids.push(s.id); unit.box = unit.box.unite(box) }
    else units.set(key, { ids: [s.id], box })
  }
  const list = [...units.values()]
  if (!list.length) return
  const frame = owners(shapes).get(list[0].ids[0]), { w, h } = useBoard.getState()
  const target = list.length > 1 ? list.map((u) => u.box).reduce((a, b) => a.unite(b))
    : frame ? new paper.Rectangle(frame.x, frame.y, frame.width, frame.height) : new paper.Rectangle(0, 0, w, h)
  const moves = new Map<string, [number, number]>()
  for (const { ids, box } of list) {
    const d: [number, number] = to === 'left' ? [target.left - box.left, 0] : to === 'right' ? [target.right - box.right, 0]
      : to === 'center' ? [target.center.x - box.center.x, 0] : to === 'top' ? [0, target.top - box.top]
      : to === 'bottom' ? [0, target.bottom - box.bottom] : [0, target.center.y - box.center.y]
    withKids(shapes, ids).forEach((id) => moves.set(id, d))
  }
  edit((all) => all.map((s) => { const d = moves.get(s.id); return d ? { ...s, x: s.x + d[0], y: s.y + d[1] } : s }))
}
