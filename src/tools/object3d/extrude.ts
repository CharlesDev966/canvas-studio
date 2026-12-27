import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import type { Extrusion } from './scene'

export function extrudeModel({ parts, style, depth, bevel, segments }: Extrusion) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg">${parts.map((p) => `<path fill-rule="${p.rule}" d="${p.d}"/>`).join('')}</svg>`
  const { paths } = new SVGLoader().parse(svg)
  const points = paths.flatMap((p) => p.subPaths.flatMap((s) => s.getPoints()))
  const size = new THREE.Box2().setFromPoints(points).getSize(new THREE.Vector2())
  const unit = Math.max(size.x, size.y) / 100 || 1 // sliders are relative to a 100-unit artwork
  const group = new THREE.Group()
  const add = (g: THREE.BufferGeometry, layer: number) => {
    g.rotateX(Math.PI) // flips SVG's downward y without turning faces inside out
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial())
    mesh.position.z = layer * unit * 0.05 // stops overlapping layers flickering
    group.add(mesh)
  }
  paths.forEach((path, layer) => {
    if (style === 'neon') {
      for (const sub of path.subPaths) {
        const line = sub.getSpacedPoints(300).map((p) => new THREE.Vector3(p.x, p.y, 0))
        const closed = line[0].distanceTo(line[line.length - 1]) < unit * 0.5
        if (closed) line.pop()
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line, closed), 600, Math.max(1, bevel) * unit, 16, closed), layer)
      }
    } else {
      const size = style === 'flat' ? 0 : bevel * unit
      for (const shape of SVGLoader.createShapes(path)) add(new THREE.ExtrudeGeometry(shape, {
        depth: depth * unit, curveSegments: 24, bevelEnabled: size > 0, bevelThickness: size, bevelSize: size, bevelOffset: -size * 0.4, bevelSegments: segments
      }), layer)
    }
  })
  return group
}
