import paper from 'paper'
import { useStore } from '../../store'
import { render } from '../../geometry'

// The shapes selected on the 2D canvas, as SVG
export function selectionSvg() {
  const { shapes, selected } = useStore.getState()
  if (!selected.length) return null
  const group = new paper.Group(render(shapes, selected))
  const node = group.exportSVG({ asString: true }) as string
  group.remove()
  return `<svg xmlns="http://www.w3.org/2000/svg">${node}</svg>`
}
