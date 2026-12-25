import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'

// Front and back get flat UVs, the sides a strip, all inside this mesh's own tile
function unwrap(g: THREE.BufferGeometry, col: number, row: number, n: number) {
  g.computeBoundingBox()
  const { min, max } = g.boundingBox!, pos = g.attributes.position, normal = g.attributes.normal
  const uv = new Float32Array(pos.count * 2), size = max.clone().sub(min)
  for (let i = 0; i < pos.count; i += 3) {
    const side = Math.abs(normal.getZ(i)) < 0.99
    const angles = [0, 1, 2].map((k) => Math.atan2(pos.getY(i + k) - (min.y + max.y) / 2, pos.getX(i + k) - (min.x + max.x) / 2) / (2 * Math.PI) + 0.5)
    const wraps = Math.max(...angles) - Math.min(...angles) > 0.5
    for (let k = 0; k < 3; k++) {
      const j = i + k
      const u = side ? (wraps && angles[k] < 0.5 ? 1 : angles[k]) : ((pos.getX(j) - min.x) / (size.x || 1)) * 0.48 + (normal.getZ(i) > 0 ? 0.01 : 0.51)
      const v = side ? ((pos.getZ(j) - min.z) / (size.z || 1)) * 0.46 + 0.02 : ((pos.getY(j) - min.y) / (size.y || 1)) * 0.46 + 0.52
      uv.set([(col + u) / n, (row + v) / n], j * 2)
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.userData = { grid: [n, n], cell: [col, row] }
}

export function svgToModel(svg: string, depth: number, round: number) {
  const { paths } = new SVGLoader().parse(svg)
  const flat = paths.flatMap((p) => p.subPaths.flatMap((s) => s.getPoints()))
  if (!flat.length) throw new Error('Empty SVG')
  const size = new THREE.Box2().setFromPoints(flat).getSize(new THREE.Vector2())
  const unit = Math.max(size.x, size.y) / 100, bevel = round * unit * 0.4
  const parts: { g: THREE.BufferGeometry; color: THREE.Color; layer: number }[] = []
  paths.forEach((path, layer) => {
    const style = path.userData!.style
    if (style.fill !== 'none') for (const shape of SVGLoader.createShapes(path)) parts.push({ layer, color: path.color, g: new THREE.ExtrudeGeometry(shape, { depth: depth * unit, bevelEnabled: round > 0, bevelThickness: bevel, bevelSize: bevel * 0.6, bevelSegments: 6, curveSegments: 16 }) })
    else if (style.stroke && style.stroke !== 'none') for (const sub of path.subPaths) {
      // a line-only drawing becomes a puffy tube
      const points = sub.getPoints().map((p) => new THREE.Vector3(p.x, p.y, 0))
      if (points.length > 1) parts.push({ layer, color: new THREE.Color().setStyle(style.stroke), g: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 3, Math.max(style.strokeWidth / 2, unit * 2), 12).toNonIndexed() })
    }
  })
  if (!parts.length) throw new Error('No shapes')
  const n = Math.ceil(Math.sqrt(parts.length)), group = new THREE.Group()
  parts.forEach(({ g, color, layer }, i) => {
    g.rotateX(Math.PI) // SVG's y axis points down
    unwrap(g, i % n, Math.floor(i / n), n)
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color }))
    mesh.position.z = layer * unit * 0.4 // later layers sit in front
    group.add(mesh)
  })
  return group
}
