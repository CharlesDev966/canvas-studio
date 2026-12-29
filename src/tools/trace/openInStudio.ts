import paper from 'paper'
import { useStore, type Shape } from '../../store'
import { useBoard } from '../../board'

export const KEY = 'cloudie:import'

// Turns a traced SVG left by /vector-trace into editable studio shapes
export function importPending() {
  if (location.pathname !== '/') return
  const svg = localStorage.getItem(KEY)
  if (!svg) return
  localStorage.removeItem(KEY)
  const scope = new paper.PaperScope()
  scope.setup(new scope.Size(1, 1))
  try {
    const found: any[] = []
    const walk = (item: any) => {
      if (item.clipMask) return
      if (item.className === 'Path' || item.className === 'CompoundPath') found.push(item)
      else item.children?.forEach(walk)
    }
    walk(scope.project.importSVG(svg, { insert: false, expandShapes: true }))
    if (found.length) {
      const all = found.reduce((box, item) => box.unite(item.bounds), found[0].bounds)
      const { w, h } = useBoard.getState()
      const k = Math.min((w * 0.8) / all.width, (h * 0.8) / all.height)
      const group = crypto.randomUUID()
      const shapes: Shape[] = found.map((item, i) => ({
        id: crypto.randomUUID(), type: 'path', name: `Trace ${i + 1}`, group, d: item.pathData, rotation: 0,
        x: (w - all.width * k) / 2 + (item.bounds.x - all.x) * k, y: (h - all.height * k) / 2 + (item.bounds.y - all.y) * k,
        width: item.bounds.width * k, height: item.bounds.height * k,
        fill: item.fillColor ? item.fillColor.toCSS(true) : null,
        stroke: item.fillColor ? null : '#000000', strokeWidth: item.fillColor ? 0 : 2
      }))
      useStore.getState().edit((list) => [...list, ...shapes])
      useStore.getState().select(shapes.map((s) => s.id))
    }
  } finally { // the drawing canvas must get Paper back even if the SVG is bad
    scope.project.remove()
    paper.activate()
  }
}
