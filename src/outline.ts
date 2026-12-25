import paper from 'paper'
import { removeBackground } from './cutout'
import { images } from './geometry'
import { fit, read } from './pen'
import { useStore, type Shape } from './store'

// Traces the outer edge of the main subject and returns it as smooth bezier nodes
export async function autoOutline(image: Shape, tolerance: number, detail: number) {
  const key = await removeBackground(image.image!, tolerance), cut = images.get(key)!
  images.delete(key)
  const k = Math.min(1, 500 / Math.max(cut.width, cut.height))
  const w = Math.round(cut.width * k) + 2, h = Math.round(cut.height * k) + 2
  const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')!
  ctx.drawImage(cut, 1, 1, w - 2, h - 2) // a clear 1px margin keeps the walk inside
  const alpha = ctx.getImageData(0, 0, w, h).data
  const solid = (i: number) => alpha[i * 4 + 3] > 127

  // keep only the biggest blob, so specks and stray shadows are ignored
  const seen = new Uint8Array(w * h)
  let best: number[] = []
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !solid(start)) continue
    const blob = [start]
    seen[start] = 1
    for (let at = 0; at < blob.length; at++) for (const n of [blob[at] - 1, blob[at] + 1, blob[at] - w, blob[at] + w]) {
      if (!seen[n] && solid(n)) { seen[n] = 1; blob.push(n) }
    }
    if (blob.length > best.length) best = blob
  }
  if (best.length < 20) return null
  const inside = new Uint8Array(w * h)
  best.forEach((i) => { inside[i] = 1 })

  // walk the boundary clockwise
  const steps = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1]
  const edge: number[] = []
  let at = best[0], back = 6, first = -1
  for (let n = 0; n < w * h; n++) {
    let dir = 0
    for (let t = 1; t <= 8; t++) { dir = (back + t) % 8; if (inside[at + steps[dir]]) break }
    if (at === best[0]) { if (first < 0) first = dir; else if (dir === first) break }
    edge.push(at)
    at += steps[dir]
    back = (dir + 4) % 8
  }

  const centre = new paper.Point(image.x + image.width / 2, image.y + image.height / 2)
  const points = edge.filter((_, i) => i % 2 === 0).map((i) =>
    new paper.Point(image.x + (((i % w) - 0.5) / (w - 2)) * image.width, image.y + ((Math.floor(i / w) - 0.5) / (h - 2)) * image.height).rotate(image.rotation, centre))
  const path = new paper.Path({ segments: points, closed: true, insert: false })
  path.simplify(((11 - detail) * image.width) / w)
  return read(path)
}

// Adds a new outline, or redraws the selected path, then opens it in the node tool
export async function applyOutline(image: Shape, target: Shape | undefined, tolerance: number, detail: number) {
  const nodes = await autoOutline(image, tolerance, detail)
  if (!nodes) return alert('No clear edge found. Try a different edge strength.')
  const st = useStore.getState()
  const id = target?.id ?? crypto.randomUUID()
  const base: Shape = target ?? { id, type: 'pen', name: `${image.name} outline`, x: 0, y: 0, width: 0, height: 0, rotation: 0, fill: null, stroke: '#3483e4', strokeWidth: 2 }
  const next = { ...base, ...fit(nodes, true) } as Shape
  st.edit((all) => (target ? all.map((s) => (s.id === id ? next : s)) : [...all, next]))
  st.setTool('node')
  st.select([id])
}
