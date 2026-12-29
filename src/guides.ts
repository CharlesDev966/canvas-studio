import paper from 'paper'
import type { Guide, Measure } from './snapping'

// Smart guides, drawn into whichever layer is active. Sizes are screen px divided by zoom.
const PINK = '#EC4899', CYAN = '#06B6D4', RED = '#F43F5E'

const stroke = (path: paper.Path, colour: string) => {
  path.strokeColor = new paper.Color(colour)
  path.strokeWidth = 1 / paper.view.zoom
  return path
}
const line = (x1: number, y1: number, x2: number, y2: number, colour: string) => stroke(new paper.Path.Line([x1, y1], [x2, y2]), colour)

// Centre a hairline on a screen pixel so it stays sharp
function crisp(v: number, axis: 'x' | 'y') {
  const view = paper.view, p = view.projectToView(new paper.Point(v, v))
  const q = view.viewToProject(new paper.Point(Math.floor(p.x) + 0.5, Math.floor(p.y) + 0.5))
  return axis === 'x' ? q.x : q.y
}

function label(text: string, at: paper.Point, colour: string) {
  const px = 1 / paper.view.zoom
  const words = new paper.PointText({ point: at.add(new paper.Point(0, 4 * px)), content: text, justification: 'center', fillColor: '#ffffff', fontSize: 11 * px, fontFamily: 'Inter, sans-serif' })
  const back = new paper.Path.Rectangle(words.bounds.expand(8 * px, 2 * px), new paper.Size(3 * px, 3 * px))
  back.fillColor = new paper.Color(colour)
  back.insertBelow(words)
}

export function drawGuides(guides: Guide[]) {
  const px = 1 / paper.view.zoom
  for (const g of guides) {
    if (g.kind === 'angle') {
      const from = new paper.Point(g.x, g.y), turn = ((g.angle % 180) + 180) % 180
      const colour = turn === 90 ? CYAN : PINK
      const reach = new paper.Point({ length: g.length, angle: g.angle - 90 })
      const ray = stroke(new paper.Path.Line(from.subtract(reach), from.add(reach)), colour)
      ray.dashArray = [4 * px, 3 * px]
      label(`${Math.round(((g.angle % 360) + 360) % 360)}°`, from.add(reach).add(new paper.Point(28 * px, 0)), colour)
      continue
    }
    const x = g.axis === 'x', colour = x ? PINK : CYAN
    if (g.kind === 'align') {
      const at = crisp(g.at, g.axis)
      x ? line(at, g.from, at, g.to, colour) : line(g.from, at, g.to, at, colour)
      for (const m of g.marks) {
        const cx = x ? at : m, cy = x ? m : at, r = 2 * px
        line(cx - r, cy - r, cx + r, cy + r, colour)
        line(cx - r, cy + r, cx + r, cy - r, colour)
      }
    } else {
      const at = crisp(g.at, x ? 'y' : 'x'), r = 4 * px
      x ? line(g.from, at, g.to, at, colour) : line(at, g.from, at, g.to, colour)
      for (const end of [g.from, g.to]) x ? line(end, at - r, end, at + r, colour) : line(at - r, end, at + r, end, colour)
    }
  }
}

export function drawMeasures(list: Measure[]) {
  const px = 1 / paper.view.zoom
  for (const m of list) {
    const flat = Math.abs(m.y2 - m.y1) < Math.abs(m.x2 - m.x1), r = 4 * px
    line(m.x1, m.y1, m.x2, m.y2, RED)
    for (const [x, y] of [[m.x1, m.y1], [m.x2, m.y2]]) flat ? line(x, y - r, x, y + r, RED) : line(x - r, y, x + r, y, RED)
    if (m.reach) line(...m.reach, RED).dashArray = [3 * px, 3 * px]
  }
  // labels go last so no line crosses them
  for (const m of list) {
    const flat = Math.abs(m.y2 - m.y1) < Math.abs(m.x2 - m.x1)
    label(`${Math.round(m.value * 10) / 10} px`, new paper.Point((m.x1 + m.x2) / 2 + (flat ? 0 : 26 * px), (m.y1 + m.y2) / 2 - (flat ? 11 * px : 0)), RED)
  }
}
