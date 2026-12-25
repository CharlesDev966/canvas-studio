import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

// Squeeze a geometry's UVs into one tile, so parts never overlap when painting arrives
function tile(g: THREE.BufferGeometry, i: number, cols: number, rows: number) {
  g.userData.grid = [cols, rows]
  const uv = g.attributes.uv
  for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % cols) + 0.02 + uv.getX(k) * 0.96) / cols, (Math.floor(i / cols) + 0.02 + uv.getY(k) * 0.96) / rows)
  return g
}
const clay = () => new THREE.MeshStandardMaterial({ color: '#c9805f' })
const mesh = (g: THREE.BufferGeometry) => new THREE.Mesh(g, clay())

function cube() {
  const g = new THREE.BoxGeometry(1.5, 1.5, 1.5), uv = g.attributes.uv
  g.userData.grid = [3, 2] // 6 faces of 4 vertices each
  for (let k = 0; k < uv.count; k++) {
    const f = Math.floor(k / 4)
    uv.setXY(k, ((f % 3) + uv.getX(k)) / 3, (Math.floor(f / 3) + uv.getY(k)) / 2)
  }
  return mesh(g)
}

function monkey() {
  const group = new THREE.Group()
  let n = 0
  const ball = (position: [number, number, number], scale: [number, number, number]) => {
    const part = mesh(tile(new THREE.SphereGeometry(1, 48, 32), n++, 4, 3))
    part.position.set(...position)
    part.scale.set(...scale)
    group.add(part)
  }
  ball([0, 0.1, 0], [1, 0.9, 0.85]) // skull
  ball([0, -0.45, 0.45], [0.68, 0.5, 0.55]) // muzzle
  for (const x of [-1, 1]) {
    ball([x * 1.15, 0.1, -0.1], [0.45, 0.55, 0.16]) // ear
    ball([x * 1.17, 0.1, 0.04], [0.25, 0.33, 0.08]) // inner ear
    ball([x * 0.33, 0.12, 0.8], [0.19, 0.21, 0.12]) // eye
    ball([x * 0.34, 0.39, 0.74], [0.38, 0.13, 0.2]) // brow
  }
  ball([0, -0.22, 0.95], [0.17, 0.1, 0.1]) // nose
  return group
}

export const primitives = {
  Sphere: () => mesh(new THREE.SphereGeometry(1, 64, 48)),
  Cube: cube,
  Torus: () => mesh(new THREE.TorusGeometry(0.85, 0.36, 48, 128)),
  Monkey: monkey
}

// Takes a URL (the sample dog) or the bytes of an uploaded file
export async function loadGltf(source: string | ArrayBuffer): Promise<THREE.Object3D> {
  const loader = new GLTFLoader()
  const gltf = typeof source === 'string' ? await loader.loadAsync(source) : await loader.parseAsync(source, '')
  return gltf.scene
}
